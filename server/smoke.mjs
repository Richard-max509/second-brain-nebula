/**
 * 最小 smoke test：假设 server 已经运行在 BASE。
 * 用法：node server/smoke.mjs
 */
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const orgId = "org_smoke";
const snapshot = {
  schemaVersion: 1,
  orgs: [{ id: orgId, name: "Smoke Org" }],
  members: [], departments: [], channels: [], messages: [],
  files: [], goals: [], tasks: [], levelConfigs: [], invites: [], audit: []
};

const health = await fetch(BASE + "/api/health");
if (!health.ok) throw new Error("health failed");
console.log("health ok");

const put = await fetch(BASE + "/api/v1/orgs/" + orgId + "/snapshot", {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(snapshot)
});
if (!put.ok) throw new Error("put failed " + put.status);
console.log("put ok", await put.text());

const get = await fetch(BASE + "/api/v1/orgs/" + orgId + "/snapshot");
if (!get.ok) throw new Error("get failed");
const data = await get.json();
if (!data.snapshot || data.snapshot.orgs[0].id !== orgId) throw new Error("snapshot mismatch");
console.log("get ok, revision", data.revision);

const wsUrl = BASE.replace(/^http/, "ws") + "/ws?org=" + orgId;
const ws = new WebSocket(wsUrl);
const message = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("ws timeout")), 5000);
  ws.addEventListener("message", (ev) => {
    clearTimeout(timer);
    resolve(JSON.parse(ev.data));
  });
  ws.addEventListener("error", () => reject(new Error("ws error")));
});
if (message.type !== "snapshot" || message.snapshot.orgs[0].id !== orgId) {
  throw new Error("ws snapshot mismatch");
}
console.log("ws ok, revision", message.revision);
ws.close();

const fileId = "file_smoke";
const filePut = await fetch(BASE + "/api/v1/files/" + fileId, {
  method: "PUT",
  headers: { "Content-Type": "text/plain", "X-File-Name": encodeURIComponent("smoke.txt") },
  body: "hello nebula"
});
if (!filePut.ok) throw new Error("file put failed");
const fileGet = await fetch(BASE + "/api/v1/files/" + fileId);
if (!fileGet.ok) throw new Error("file get failed");
if ((await fileGet.text()) !== "hello nebula") throw new Error("file content mismatch");
console.log("file ok");
await fetch(BASE + "/api/v1/files/" + fileId, { method: "DELETE" });
