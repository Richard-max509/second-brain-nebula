/**
 * Nebula OS · Stage 5 轻量自托管服务
 *
 * 零第三方依赖：
 * - node:http / node:fs / node:crypto
 * - node:sqlite（Node 22.5+）
 * - 手写最小 WebSocket
 *
 * 启动：
 *   node server/server.mjs
 * 默认：
 *   http://127.0.0.1:8787/
 *
 * 环境变量：
 *   PORT=8787
 *   HOST=127.0.0.1
 *   NEBULA_TOKEN=可选，设置后 API/WS 需要 Bearer token
 */

import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createDefaultOrg } from "../shared/model.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "nebula.db");
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const TOKEN = process.env.NEBULA_TOKEN || "";
const MAX_BODY = 25 * 1024 * 1024;

await fsp.mkdir(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS snapshots (
    org_id TEXT PRIMARY KEY,
    json TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS org_members (
    org_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (org_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS org_invites (
    code_hash TEXT PRIMARY KEY,
    org_id TEXT NOT NULL,
    role TEXT NOT NULL,
    expires_at TEXT,
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

const getSnapshot = db.prepare("SELECT json, revision FROM snapshots WHERE org_id = ?");
const putSnapshot = db.prepare(`
  INSERT INTO snapshots (org_id, json, revision, updated_at)
  VALUES (?, ?, 1, ?)
  ON CONFLICT(org_id) DO UPDATE SET
    json = excluded.json,
    revision = snapshots.revision + 1,
    updated_at = excluded.updated_at
  RETURNING revision
`);
const getFile = db.prepare("SELECT name, mime, size, data FROM files WHERE id = ?");
const putFile = db.prepare(`
  INSERT INTO files (id, name, mime, size, data, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name=excluded.name, mime=excluded.mime, size=excluded.size, data=excluded.data
`);
const delFile = db.prepare("DELETE FROM files WHERE id = ?");

const getUserByName = db.prepare("SELECT * FROM users WHERE name = ?");
const getUserById = db.prepare("SELECT * FROM users WHERE id = ?");
const addUser = db.prepare("INSERT INTO users (id, name, password_hash, created_at) VALUES (?, ?, ?, ?)");
const addSession = db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)");
const getSession = db.prepare(`
  SELECT s.user_id, s.expires_at, u.name
  FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ?
`);
const delSession = db.prepare("DELETE FROM sessions WHERE token_hash = ?");
const getMembership = db.prepare("SELECT role FROM org_members WHERE org_id = ? AND user_id = ?");
const addMembership = db.prepare("INSERT OR REPLACE INTO org_members (org_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)");
const listMemberships = db.prepare(`
  SELECT m.org_id, m.role, s.json FROM org_members m
  LEFT JOIN snapshots s ON s.org_id = m.org_id
  WHERE m.user_id = ?
`);
const addInvite = db.prepare(`
  INSERT INTO org_invites (code_hash, org_id, role, expires_at, max_uses, used_count, revoked, created_at)
  VALUES (?, ?, ?, ?, ?, 0, 0, ?)
`);
const getInvite = db.prepare("SELECT * FROM org_invites WHERE code_hash = ?");
const useInvite = db.prepare("UPDATE org_invites SET used_count = used_count + 1 WHERE code_hash = ?");
const revokeInviteStmt = db.prepare("UPDATE org_invites SET revoked = 1 WHERE code_hash = ?");
const listInvites = db.prepare("SELECT code_hash, role, expires_at, max_uses, used_count, revoked, created_at FROM org_invites WHERE org_id = ? ORDER BY created_at DESC");

// ---------------- WebSocket（最小实现） ----------------
const clients = new Map(); // orgId -> Set(socket)

function wsFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x81;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}

function wsSend(socket, obj) {
  if (!socket.writable) return;
  try { socket.write(wsFrame(JSON.stringify(obj))); } catch (e) {}
}

function broadcast(orgId, obj) {
  const set = clients.get(orgId);
  if (!set) return;
  for (const socket of set) wsSend(socket, obj);
}

function wsParse(socket, buf, orgId) {
  let off = 0;
  while (off + 2 <= buf.length) {
    const b0 = buf[off];
    const b1 = buf[off + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let p = off + 2;
    if (len === 126) {
      if (p + 2 > buf.length) break;
      len = buf.readUInt16BE(p); p += 2;
    } else if (len === 127) {
      if (p + 8 > buf.length) break;
      len = Number(buf.readBigUInt64BE(p)); p += 8;
    }
    const maskLen = masked ? 4 : 0;
    if (p + maskLen + len > buf.length) break;
    let payload = buf.subarray(p + maskLen, p + maskLen + len);
    if (masked) {
      const mask = buf.subarray(p, p + 4);
      const out = Buffer.alloc(len);
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i % 4];
      payload = out;
    }
    off = p + maskLen + len;

    if (opcode === 0x8) {
      try { socket.end(); } catch (e) {}
      return;
    }
    if (opcode === 0x9) {
      // pong
      const pong = Buffer.concat([Buffer.from([0x8a, payload.length]), payload]);
      try { socket.write(pong); } catch (e) {}
    }
    // 文本帧当前不需要处理；客户端通过 HTTP PUT 写快照
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const origin = req.headers.origin || "*";
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-File-Name");
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);

    // 短期邀请链接：/j/ABCD1234
    if (/^\/j\/[A-Z0-9]{4,16}$/.test(url.pathname)) {
      return await serveStatic(res, "/dist/nebula.html");
    }

    if (url.pathname === "/") {
      res.writeHead(302, { Location: "/dist/nebula.html" });
      res.end();
      return;
    }
    await serveStatic(res, url.pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    }
    res.end(JSON.stringify({ error: e.message }));
  }
});

function authorized(req, url) {
  if (!TOKEN) return true;
  const h = req.headers.authorization || "";
  return h === `Bearer ${TOKEN}` || url.searchParams.get("token") === TOKEN;
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("请求体超过 25MB"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return salt + ":" + hash;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 64);
  const want = Buffer.from(hash, "hex");
  return test.length === want.length && crypto.timingSafeEqual(test, want);
}

function tokenHash(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function newSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 7 * 86400000).toISOString();
  addSession.run(tokenHash(token), userId, expires, new Date().toISOString());
  return token;
}

function sessionUser(req, url) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : url.searchParams.get("token");
  if (!token) return null;
  const row = getSession.get(tokenHash(token));
  if (!row) return null;
  if (Date.now() > new Date(row.expires_at).getTime()) return null;
  return { id: row.user_id, name: row.name };
}

function roleRank(role) {
  return role === "owner" ? 3 : role === "admin" ? 2 : role === "member" ? 1 : 0;
}

function orgRole(req, url, orgId) {
  const user = sessionUser(req, url);
  if (user) {
    const row = getMembership.get(orgId, user.id);
    return { user, role: row ? row.role : null };
  }
  // 兼容 Stage 5 本地模式：没有设置 NEBULA_TOKEN 时允许匿名 owner
  if (!TOKEN) return { user: null, role: "owner" };
  // 全局运维 token 视为 owner（仅本地/运维）
  const h = req.headers.authorization || "";
  if (h === `Bearer ${TOKEN}` || url.searchParams.get("token") === TOKEN) {
    return { user: null, role: "owner" };
  }
  return { user: null, role: null };
}

function inviteCodeHash(code) {
  return crypto.createHash("sha256").update(String(code).toUpperCase()).digest("hex");
}

function makeInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
}

function addMemberToSnapshot(orgId, user, role) {
  const row = getSnapshot.get(orgId);
  if (!row) throw new Error("组织不存在");
  const snap = JSON.parse(row.json);
  if (!snap.members.some((m) => m.userId === user.id)) {
    const id = "mem_" + crypto.randomBytes(8).toString("hex");
    snap.members.push({
      id, userId: user.id, name: user.name, role,
      departmentIds: [], isNonDepartment: true,
      avatarColor: "#9bffcb", status: "active",
      xp: 0, level: 1, joinedAt: new Date().toISOString()
    });
    putSnapshot.run(orgId, JSON.stringify(snap), new Date().toISOString());
  }
  return JSON.parse(getSnapshot.get(orgId).json);
}

function createOrgForUser(user, name) {
  const orgId = "org_" + crypto.randomBytes(8).toString("hex");
  const snap = createDefaultOrg({ name, ownerName: user.name });
  snap.orgs[0].id = orgId;
  const owner = snap.members.find((m) => m.role === "owner");
  if (owner) {
    owner.id = "mem_" + crypto.randomBytes(8).toString("hex");
    owner.userId = user.id;
    owner.name = user.name;
    snap.orgs[0].ownerId = owner.id;
  }
  for (const m of snap.members) {
    if (m.role === "owner") continue;
    m.isPlaceholder = true;
  }
  putSnapshot.run(orgId, JSON.stringify(snap), new Date().toISOString());
  addMembership.run(orgId, user.id, "owner", new Date().toISOString());
  return { orgId, snapshot: snap };
}

async function handleApi(req, res, url) {
  const json = (code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(obj));
  };

  if (url.pathname === "/api/health") return json(200, { ok: true, time: new Date().toISOString() });

  // ---------------- 账号 ----------------
  if (url.pathname === "/api/auth/register" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const name = String(body.name || "").trim();
    const password = String(body.password || "");
    if (name.length < 2 || password.length < 6) return json(400, { error: "名字至少 2 字，密码至少 6 位" });
    if (getUserByName.get(name)) return json(409, { error: "名字已存在" });
    const user = { id: "usr_" + crypto.randomBytes(8).toString("hex"), name };
    addUser.run(user.id, name, hashPassword(password), new Date().toISOString());
    const token = newSession(user.id);
    return json(200, { token, user });
  }

  if (url.pathname === "/api/auth/login" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const name = String(body.name || "").trim();
    const password = String(body.password || "");
    const row = getUserByName.get(name);
    if (!row || !verifyPassword(password, row.password_hash)) return json(401, { error: "名字或密码不对" });
    const token = newSession(row.id);
    return json(200, { token, user: { id: row.id, name: row.name } });
  }

  if (url.pathname === "/api/auth/me" && req.method === "GET") {
    const u = sessionUser(req, url);
    if (!u) return json(401, { error: "unauthorized" });
    return json(200, { user: u });
  }

  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : url.searchParams.get("token");
    if (token) delSession.run(tokenHash(token));
    return json(200, { ok: true });
  }

  const currentUser = sessionUser(req, url);
  if (!authorized(req, url) && !currentUser) return json(401, { error: "unauthorized" });

  // ---------------- 组织 ----------------
  if (url.pathname === "/api/orgs") {
    if (!currentUser) return json(401, { error: "login required" });
    if (req.method === "GET") {
      const rows = listMemberships.all(currentUser.id);
      return json(200, {
        orgs: rows.map((r) => {
          let name = r.org_id;
          try { name = JSON.parse(r.json).orgs[0].name; } catch (e) {}
          return { id: r.org_id, name, role: r.role };
        })
      });
    }
    if (req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      const name = String(body.name || "").trim() || "未命名组织";
      const created = createOrgForUser(currentUser, name);
      return json(200, { orgId: created.orgId, snapshot: created.snapshot, role: "owner" });
    }
  }

  // 成员
  let m = url.pathname.match(/^\/api\/orgs\/([^/]+)\/members$/);
  if (m && req.method === "GET") {
    const orgId = decodeURIComponent(m[1]);
    const { role } = orgRole(req, url, orgId);
    if (!role) return json(403, { error: "forbidden" });
    const row = getSnapshot.get(orgId);
    if (!row) return json(404, { error: "not found" });
    return json(200, { members: JSON.parse(row.json).members || [] });
  }

  m = url.pathname.match(/^\/api\/orgs\/([^/]+)\/members\/([^/]+)\/role$/);
  if (m && req.method === "POST") {
    const orgId = decodeURIComponent(m[1]);
    const memberId = decodeURIComponent(m[2]);
    const { role } = orgRole(req, url, orgId);
    if (roleRank(role) < 3) return json(403, { error: "only owner can change roles" });
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const nextRole = body.role;
    if (!["admin", "member"].includes(nextRole)) return json(400, { error: "invalid role" });
    const row = getSnapshot.get(orgId);
    if (!row) return json(404, { error: "not found" });
    const snap = JSON.parse(row.json);
    const mem = (snap.members || []).find((x) => x.id === memberId);
    if (!mem || mem.role === "owner") return json(400, { error: "cannot change this member" });
    mem.role = nextRole;
    putSnapshot.run(orgId, JSON.stringify(snap), new Date().toISOString());
    if (mem.userId) addMembership.run(orgId, mem.userId, nextRole, new Date().toISOString());
    broadcast(orgId, { type: "snapshot", revision: getSnapshot.get(orgId).revision, snapshot: snap });
    return json(200, { ok: true, member: mem });
  }

  m = url.pathname.match(/^\/api\/orgs\/([^/]+)\/members\/([^/]+)$/);
  if (m && req.method === "DELETE") {
    const orgId = decodeURIComponent(m[1]);
    const memberId = decodeURIComponent(m[2]);
    const { role } = orgRole(req, url, orgId);
    if (roleRank(role) < 3) return json(403, { error: "only owner can remove members" });
    const row = getSnapshot.get(orgId);
    if (!row) return json(404, { error: "not found" });
    const snap = JSON.parse(row.json);
    const mem = (snap.members || []).find((x) => x.id === memberId);
    if (!mem || mem.role === "owner") return json(400, { error: "cannot remove owner" });
    snap.members = snap.members.filter((x) => x.id !== memberId);
    putSnapshot.run(orgId, JSON.stringify(snap), new Date().toISOString());
    if (mem.userId) db.prepare("DELETE FROM org_members WHERE org_id = ? AND user_id = ?").run(orgId, mem.userId);
    broadcast(orgId, { type: "snapshot", revision: getSnapshot.get(orgId).revision, snapshot: snap });
    return json(200, { ok: true });
  }

  m = url.pathname.match(/^\/api\/orgs\/([^/]+)\/transfer$/);
  if (m && req.method === "POST") {
    const orgId = decodeURIComponent(m[1]);
    const { role } = orgRole(req, url, orgId);
    if (roleRank(role) < 3) return json(403, { error: "only owner can transfer" });
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const memberId = String(body.memberId || "");
    const row = getSnapshot.get(orgId);
    if (!row) return json(404, { error: "not found" });
    const snap = JSON.parse(row.json);
    const target = (snap.members || []).find((x) => x.id === memberId);
    if (!target || !target.userId) return json(400, { error: "目标必须是已登录成员" });
    const oldOwner = (snap.members || []).find((x) => x.role === "owner");
    if (!oldOwner) return json(400, { error: "no owner" });
    oldOwner.role = "admin";
    target.role = "owner";
    snap.orgs[0].ownerId = target.id;
    putSnapshot.run(orgId, JSON.stringify(snap), new Date().toISOString());
    if (oldOwner.userId) addMembership.run(orgId, oldOwner.userId, "admin", new Date().toISOString());
    addMembership.run(orgId, target.userId, "owner", new Date().toISOString());
    broadcast(orgId, { type: "snapshot", revision: getSnapshot.get(orgId).revision, snapshot: snap });
    return json(200, { ok: true });
  }

  // 邀请码
  m = url.pathname.match(/^\/api\/orgs\/([^/]+)\/invites$/);
  if (m) {
    const orgId = decodeURIComponent(m[1]);
    const { role } = orgRole(req, url, orgId);
    if (roleRank(role) < 2) return json(403, { error: "admin required" });
    if (req.method === "GET") {
      return json(200, {
        invites: listInvites.all(orgId).map((r) => ({
          id: r.code_hash, hint: r.code_hash.slice(0, 8), role: r.role,
          expiresAt: r.expires_at, maxUses: r.max_uses, usedCount: r.used_count,
          revoked: !!r.revoked, createdAt: r.created_at
        }))
      });
    }
    if (req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      const role2 = body.role === "admin" ? "admin" : "member";
      const ttl = Number(body.ttlHours || 24);
      const maxUses = Math.max(1, Math.min(100, Number(body.maxUses || 1)));
      const code = makeInviteCode();
      const expiresAt = ttl > 0 ? new Date(Date.now() + ttl * 3600000).toISOString() : null;
      addInvite.run(inviteCodeHash(code), orgId, role2, expiresAt, maxUses, new Date().toISOString());
      return json(200, {
        code, orgId, role: role2, expiresAt, maxUses,
        link: `http://${req.headers.host || "127.0.0.1:8787"}/j/${code}`
      });
    }
  }

  m = url.pathname.match(/^\/api\/orgs\/([^/]+)\/invites\/([^/]+)$/);
  if (m && req.method === "DELETE") {
    const orgId = decodeURIComponent(m[1]);
    const inviteId = decodeURIComponent(m[2]);
    const { role } = orgRole(req, url, orgId);
    if (roleRank(role) < 2) return json(403, { error: "admin required" });
    revokeInviteStmt.run(inviteId);
    return json(200, { ok: true });
  }

  m = url.pathname.match(/^\/api\/invites\/([^/]+)$/);
  if (m && req.method === "GET") {
    const code = decodeURIComponent(m[1]).toUpperCase();
    const row = getInvite.get(inviteCodeHash(code));
    if (!row) return json(404, { error: "邀请码不存在" });
    let name = row.org_id;
    try { name = JSON.parse(getSnapshot.get(row.org_id).json).orgs[0].name; } catch (e) {}
    return json(200, {
      code, orgId: row.org_id, orgName: name, role: row.role,
      expiresAt: row.expires_at, maxUses: row.max_uses, usedCount: row.used_count,
      revoked: !!row.revoked
    });
  }

  m = url.pathname.match(/^\/api\/invites\/([^/]+)\/join$/);
  if (m && req.method === "POST") {
    if (!currentUser) return json(401, { error: "login required" });
    const code = decodeURIComponent(m[1]).toUpperCase();
    const row = getInvite.get(inviteCodeHash(code));
    if (!row || row.revoked) return json(404, { error: "邀请码无效" });
    if (row.expires_at && Date.now() > new Date(row.expires_at).getTime()) return json(400, { error: "邀请码已过期" });
    if (row.used_count >= row.max_uses) return json(400, { error: "邀请码已用完" });
    addMembership.run(row.org_id, currentUser.id, row.role, new Date().toISOString());
    useInvite.run(inviteCodeHash(code));
    const snap = addMemberToSnapshot(row.org_id, currentUser, row.role);
    return json(200, { orgId: row.org_id, role: row.role, snapshot: snap });
  }

  // /api/v1/orgs/:id/snapshot
  m = url.pathname.match(/^\/api\/v1\/orgs\/([^/]+)\/snapshot$/);
  if (m) {
    const orgId = decodeURIComponent(m[1]);
    const { role } = orgRole(req, url, orgId);
    if (!role) return json(403, { error: "forbidden" });
    if (req.method === "GET") {
      const row = getSnapshot.get(orgId);
      if (!row) return json(404, { error: "not found" });
      return json(200, { snapshot: JSON.parse(row.json), revision: row.revision });
    }
    if (req.method === "PUT") {
      if (roleRank(role) < 2) return json(403, { error: "admin required" });
      const body = await readBody(req);
      let snap;
      try { snap = JSON.parse(body.toString("utf8")); } catch (e) { return json(400, { error: "invalid json" }); }
      if (!snap || !Array.isArray(snap.orgs) || !snap.orgs.length) return json(400, { error: "invalid snapshot" });
      const row = putSnapshot.get(orgId, JSON.stringify(snap), new Date().toISOString());
      const revision = row ? row.revision : 1;
      broadcast(orgId, { type: "snapshot", revision, snapshot: snap });
      return json(200, { ok: true, revision });
    }
    return json(405, { error: "method not allowed" });
  }

  // /api/v1/files/:id
  m = url.pathname.match(/^\/api\/v1\/files\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (req.method === "PUT") {
      const body = await readBody(req);
      const name = decodeURIComponent(req.headers["x-file-name"] || id);
      const mime = req.headers["content-type"] || "application/octet-stream";
      putFile.run(id, name, mime, body.length, body, new Date().toISOString());
      return json(200, { ok: true, id, name, mime, size: body.length });
    }
    if (req.method === "GET") {
      const row = getFile.get(id);
      if (!row) return json(404, { error: "not found" });
      res.writeHead(200, {
        "Content-Type": row.mime,
        "Content-Length": row.size,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(row.name)}`,
        "Cache-Control": "no-store",
      });
      res.end(row.data);
      return;
    }
    if (req.method === "DELETE") {
      delFile.run(id);
      return json(200, { ok: true });
    }
    return json(405, { error: "method not allowed" });
  }

  json(404, { error: "not found" });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
};

async function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.includes("\0")) { res.writeHead(400); res.end(); return; }
  const abs = path.resolve(ROOT, "." + rel);
  if (!abs.startsWith(ROOT + path.sep) && abs !== ROOT) { res.writeHead(403); res.end(); return; }
  let stat;
  try { stat = await fsp.stat(abs); } catch (e) { res.writeHead(404); res.end("not found"); return; }
  if (!stat.isFile()) { res.writeHead(404); res.end("not found"); return; }
  const ext = path.extname(abs).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": "no-cache",
  });
  fs.createReadStream(abs).pipe(res);
}

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname !== "/ws") { socket.destroy(); return; }
  if (!authorized(req, url)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  const orgId = url.searchParams.get("org") || "";
  if (!orgId) { socket.destroy(); return; }
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  if (!clients.has(orgId)) clients.set(orgId, new Set());
  clients.get(orgId).add(socket);

  const row = getSnapshot.get(orgId);
  if (row) wsSend(socket, { type: "snapshot", revision: row.revision, snapshot: JSON.parse(row.json) });

  let buf = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    wsParse(socket, buf, orgId);
    // 保守：一帧正常不会超过 1MB；这里直接清空已处理部分
    if (buf.length > 2 * 1024 * 1024) buf = Buffer.alloc(0);
  });
  const cleanup = () => {
    const set = clients.get(orgId);
    if (set) {
      set.delete(socket);
      if (!set.size) clients.delete(orgId);
    }
  };
  socket.on("close", cleanup);
  socket.on("end", cleanup);
  socket.on("error", cleanup);
});

server.listen(PORT, HOST, () => {
  console.log(`[nebula] http://${HOST}:${PORT}/`);
  console.log(`[nebula] app: http://${HOST}:${PORT}/dist/nebula.html`);
  console.log(`[nebula] sqlite: ${DB_PATH}`);
  console.log(`[nebula] auth: ${TOKEN ? "token required" : "local open"}`);
});
