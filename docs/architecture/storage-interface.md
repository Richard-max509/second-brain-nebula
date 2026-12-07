# Stage 1 · 存储接口层

> 目标：让页面只依赖一个 `StorageAdapter`，不直接碰 `localStorage`、`fetch`、`WebSocket`。
> 代码参考：[`shared/storage.mjs`](../../shared/storage.mjs)

---

## 1. 统一接口

```ts
interface StorageAdapter {
  load(): Promise<Snapshot> | Snapshot
  save(snapshot: Snapshot): Promise<Snapshot> | Snapshot
  subscribe(fn: (snapshot: Snapshot, source: "local" | "remote") => void): () => void
  getStatus(): StorageStatus
  exportSnapshot(): string
  importSnapshot(json: string): Snapshot
  dispose(): void
}
```

### StorageStatus

```json
{
  "mode": "local",
  "connected": true,
  "label": "本机存储 · 仅此浏览器",
  "lastSyncedAt": null
}
```

页面右上角必须显示：

- 🟢 `已连接社团服务`
- 🟡 `未连接 · 本地缓存`
- ⚪ `本机存储 · 仅此浏览器`

> 不允许让用户误以为本地数据已经云端同步。

---

## 2. 本地/单机模式

`LocalStorageAdapter`：

- key：`nebula.os.v1`
- 存储：`localStorage`（无则内存 fallback）
- 同步：同浏览器 `BroadcastChannel("nebula.os.sync")`
- 导出：完整 JSON 快照
- 导入：校验 + `migrateSnapshot` + 覆盖/合并
- 适用：演示、单机起步、离线

### 本地快照格式

就是 `data-model.md` 中的 `Snapshot` 外壳。  
不包含图片/视频二进制；文件内容由未来 `FileStore` 处理，先记录 `storageKey`。

### 本地模式的边界

- 换浏览器/换电脑不会自动同步
- 清缓存会丢数据
- 多人跨设备不能实时协作
- `BroadcastChannel` 只在同源、同浏览器生效

---

## 3. 轻量自托管模式

`HttpStorageAdapter` 的约定：

```text
baseUrl: http://127.0.0.1:8787
Authorization: Bearer <token>
```

### 3.1 快照

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/v1/orgs/:orgId/snapshot` | 拉取完整快照 |
| `PUT` | `/api/v1/orgs/:orgId/snapshot` | 保存快照（带 `revision`） |

### 3.2 组织/成员/部门

```text
POST   /api/v1/orgs
PATCH  /api/v1/orgs/:orgId
GET    /api/v1/orgs/:orgId/members
POST   /api/v1/orgs/:orgId/members
PATCH  /api/v1/orgs/:orgId/members/:memberId
GET    /api/v1/orgs/:orgId/departments
POST   /api/v1/orgs/:orgId/departments
PATCH  /api/v1/orgs/:orgId/departments/:id
```

### 3.3 频道/消息

```text
GET    /api/v1/orgs/:orgId/channels
POST   /api/v1/orgs/:orgId/channels
GET    /api/v1/channels/:channelId/messages?before=&limit=
POST   /api/v1/channels/:channelId/messages
PATCH  /api/v1/messages/:messageId
POST   /api/v1/messages/:messageId/convert   { to: "task"|"file"|"nebula" }
```

### 3.4 文件

```text
POST   /api/v1/orgs/:orgId/files        multipart/form-data
GET    /api/v1/files/:fileId            metadata
GET    /api/v1/files/:fileId/content    binary / preview
POST   /api/v1/files/:fileId/versions   新版本
```

- 服务端存本地目录或对象存储
- 数据库只存 `storageKey`，不存绝对路径
- 权限在下载接口再次校验

### 3.5 目标/任务

```text
GET    /api/v1/orgs/:orgId/goals
POST   /api/v1/orgs/:orgId/goals
PATCH  /api/v1/goals/:goalId
GET    /api/v1/goals/:goalId/tasks
POST   /api/v1/goals/:goalId/tasks
PATCH  /api/v1/tasks/:taskId
```

### 3.6 等级

```text
GET    /api/v1/orgs/:orgId/levels
PATCH  /api/v1/orgs/:orgId/levels
POST   /api/v1/orgs/:orgId/levels/award   { memberId, action, amount?, refId? }
```

- `award` 只能由 owner/admin 或系统规则触发
- 手动加分写 `audit`

### 3.7 局部星云邀请码

```text
POST   /api/v1/orgs/:orgId/invites
GET    /api/v1/invites/:code
POST   /api/v1/invites/:code/accept
POST   /api/v1/invites/:inviteId/revoke
```

- 服务端必须重新执行 `selectSubgraph` 校验
- 数据库只存 `codeHash`，不存明文 code
- `accept` 返回的 payload 只含 `snapshot` 子图

### 3.8 WebSocket

```text
WS /ws?org=:orgId&token=:token
```

事件：

```json
{ "type": "snapshot", "revision": 12, "snapshot": { ... } }
{ "type": "message.created", "channelId": "ch_1", "message": { ... } }
{ "type": "task.updated", "task": { ... } }
{ "type": "member.joined", "member": { ... } }
{ "type": "invite.revoked", "inviteId": "inv_1" }
```

客户端断线后：

1. 指数退避重连
2. 重连成功先 `GET snapshot`
3. 用 `revision` 对比，拉增量或全量
4. 未发送操作进入本地队列

---

## 4. 离线队列与冲突

Stage 1 只定义结构：

```json
{
  "id": "op_...",
  "orgId": "org_...",
  "type": "message.create",
  "payload": {},
  "createdAt": "2026-12-07T12:00:00.000Z",
  "idempotencyKey": "uuid",
  "attempts": 0
}
```

规则：

- 所有写操作带 `idempotencyKey`，服务端去重。
- 冲突优先服务端 `revision`；本地未同步操作保留。
- 不用“最后写入者覆盖一切”处理资金/任务状态。
- 删除用软删除；冲突时保留双方记录并提示。

---

## 5. 从本地迁移到服务端

```text
本机 local snapshot
  → 用户填服务地址/登录
  → POST /api/v1/orgs/import
  → 服务端返回 orgId + revision
  → 本地适配器切换为 HttpStorageAdapter
  → 本地快照保留为备份，不删除
```

迁移必须：

- 显示“本地数据不会自动删除”
- 允许导出备份
- 失败可回退本地模式

---

## 6. 安全边界

- 前端隐藏按钮 ≠ 权限；服务端必须校验 role/department/membership。
- 邀请码只返回局部子图，服务端再次裁剪。
- 文件下载校验 `visibility`。
- API Key / LLM Key 不放服务端数据库；BYO 模式只存客户端/系统钥匙串。
- 日志不打印 token、邀请码明文、文件内容。
- 所有上传限制 MIME/大小，文件名做路径穿越防护。

---

## 7. 页面接入方式（Stage 2）

页面只做：

```js
const storage = createStorageAdapter({ mode: "local" });
const snapshot = await storage.load();
storage.subscribe((snap, source) => render(snap, source));
await storage.save(nextSnapshot);
```

禁止：

```js
// 不要
localStorage.setItem("...", JSON.stringify(...));
fetch("/api/..."); // 散落在组件里
new BroadcastChannel("..."); // 散落在页面里
```

所有存储细节收敛到适配器，页面只认 `Snapshot`。
