const BASE = process.env.BASE || "http://127.0.0.1:8787";
const uniq = Date.now().toString(36).slice(-5);

async function post(path, body, token) {
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(body)
  });
  return { status: r.status, data: await r.json() };
}
async function get(path, token) {
  const r = await fetch(BASE + path, { headers: token ? { Authorization: "Bearer " + token } : {} });
  return { status: r.status, data: await r.json() };
}

const owner = await post("/api/auth/register", { name: "owner_" + uniq, password: "pass1234" });
if (owner.status !== 200) throw new Error("register owner " + JSON.stringify(owner));
const org = await post("/api/orgs", { name: "社团 " + uniq }, owner.data.token);
if (org.status !== 200) throw new Error("create org " + JSON.stringify(org));
const orgId = org.data.orgId;

const inv = await post(`/api/orgs/${orgId}/invites`, { role: "member", ttlHours: 24, maxUses: 2 }, owner.data.token);
if (inv.status !== 200) throw new Error("invite " + JSON.stringify(inv));

const member = await post("/api/auth/register", { name: "member_" + uniq, password: "pass1234" });
if (member.status !== 200) throw new Error("register member");
const join = await post(`/api/invites/${inv.data.code}/join`, {}, member.data.token);
if (join.status !== 200) throw new Error("join " + JSON.stringify(join));
if (join.data.orgId !== orgId) throw new Error("join org mismatch");

const orgs = await get("/api/orgs", member.data.token);
if (!orgs.data.orgs.some((o) => o.id === orgId)) throw new Error("org list missing");

const snapAsMember = await get(`/api/v1/orgs/${orgId}/snapshot`, member.data.token);
if (snapAsMember.status !== 200) throw new Error("member snapshot");
const putAsMember = await fetch(BASE + `/api/v1/orgs/${orgId}/snapshot`, {
  method: "PUT", headers: { Authorization: "Bearer " + member.data.token, "Content-Type": "application/json" },
  body: JSON.stringify(snapAsMember.data.snapshot)
});
if (putAsMember.status !== 403) throw new Error("member PUT should be 403, got " + putAsMember.status);

const members = await get(`/api/orgs/${orgId}/members`, owner.data.token);
const m = members.data.members.find((x) => x.userId !== undefined && x.role === "member");
if (!m) throw new Error("member not in snapshot");
const promoted = await post(`/api/orgs/${orgId}/members/${m.id}/role`, { role: "admin" }, owner.data.token);
if (promoted.status !== 200) throw new Error("promote " + JSON.stringify(promoted));

const transferred = await post(`/api/orgs/${orgId}/transfer`, { memberId: m.id }, owner.data.token);
if (transferred.status !== 200) throw new Error("transfer " + JSON.stringify(transferred));
const orgsAfter = await get("/api/orgs", member.data.token);
const mine = orgsAfter.data.orgs.find((o) => o.id === orgId);
if (!mine || mine.role !== "owner") throw new Error("transfer role mismatch");

const removed = await fetch(BASE + `/api/orgs/${orgId}/members/${members.data.members.find((x) => x.role === "admin").id}`, {
  method: "DELETE", headers: { Authorization: "Bearer " + member.data.token }
});
if (removed.status !== 200) throw new Error("remove old owner failed " + removed.status);

console.log("auth/org/invite ok", { orgId, code: inv.data.code, memberId: m.id });
