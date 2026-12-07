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

async function handleApi(req, res, url) {
  const json = (code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(obj));
  };

  if (url.pathname === "/api/health") return json(200, { ok: true, time: new Date().toISOString() });
  if (!authorized(req, url)) return json(401, { error: "unauthorized" });

  // /api/v1/orgs/:id/snapshot
  let m = url.pathname.match(/^\/api\/v1\/orgs\/([^/]+)\/snapshot$/);
  if (m) {
    const orgId = decodeURIComponent(m[1]);
    if (req.method === "GET") {
      const row = getSnapshot.get(orgId);
      if (!row) return json(404, { error: "not found" });
      return json(200, { snapshot: JSON.parse(row.json), revision: row.revision });
    }
    if (req.method === "PUT") {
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
