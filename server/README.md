# Nebula OS · 轻量自托管服务

零第三方依赖，Node.js 22.5+。

- HTTP API
- 手写最小 WebSocket
- `node:sqlite`（Node 22.5+ 内置）
- 本地文件目录

## 启动

```bash
# 项目根目录
node server/server.mjs
```

然后打开：

```
http://127.0.0.1:8787/
```

或：

```bash
cd server
node server.mjs
```

Windows 可双击项目根目录的：

```
启动社团服务.bat
```

> 需要系统 PATH 里有 `node`。没有 Node 时，先安装 Node 22.5+。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8787` | 端口 |
| `HOST` | `127.0.0.1` | 监听地址；局域网用 `0.0.0.0` |
| `NEBULA_TOKEN` | 空 | 设置后 API/WS 需要 Bearer token |

示例：

```powershell
$env:HOST="0.0.0.0"
$env:NEBULA_TOKEN="change-me"
node server/server.mjs
```

## 数据

```
server/data/nebula.db        SQLite：快照 + 文件
server/data/nebula.db-wal    WAL
```

备份：停服务后复制 `server/data/`。  
不要提交 `server/data/` 到 Git。

## API

```text
POST   /api/auth/register        { name, password }
POST   /api/auth/login           { name, password }
GET    /api/auth/me
POST   /api/auth/logout

GET    /api/orgs
POST   /api/orgs                 { name }
GET    /api/orgs/:id/members
POST   /api/orgs/:id/members/:memberId/role

POST   /api/orgs/:id/invites     { role, ttlHours, maxUses }
GET    /api/orgs/:id/invites
DELETE /api/orgs/:id/invites/:id
GET    /api/invites/:code
POST   /api/invites/:code/join

GET    /api/health
GET    /api/v1/orgs/:orgId/snapshot
PUT    /api/v1/orgs/:orgId/snapshot

GET    /api/v1/files/:fileId
PUT    /api/v1/files/:fileId
DELETE /api/v1/files/:fileId

WS     /ws?org=:orgId&token=...
```

文件 PUT 用原始 body，不解析 multipart：

```http
Content-Type: image/png
X-File-Name: %E6%B5%B7%E6%8A%A5.png
```

## 前端连接

1. 启动服务
2. 打开 `http://127.0.0.1:8787/`
3. 底部 **组织工作台** → 概览 → **连接社团服务**
4. 地址填 `http://127.0.0.1:8787`
5. 没设 token 就留空
6. 其他设备打开同一地址，连接后同步

> 同一组织 id 共用一份快照。多设备需要能访问服务器 IP/域名。

## Docker

```bash
docker compose up -d
```

默认端口 `8787`，数据卷 `./server/data`。

## 当前边界

- 只有一个组织快照表，没有完整多租户
- 没有密码登录；只有可选 Bearer token
- 没有角色服务端校验
- 没有邀请码服务端表（客户端仍是自包含码）
- 没有文件分片/断点续传
- WebSocket 只广播完整快照，不是增量事件
- 不适合公网大规模部署；社团/局域网够用

## 开源准备

- MIT
- 没有境外 CDN/外网依赖
- 前端字体用系统字体
- demo 数据为合成数据
- 真实部署请改 `NEBULA_TOKEN`，不要裸奔到公网
