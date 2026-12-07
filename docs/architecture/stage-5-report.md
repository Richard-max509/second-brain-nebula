# Stage 5 报告：轻量后端与开源准备

> 日期：2026-12-07  
> 状态：**Stage 5 MVP 完成**  
> 目标：一台校内机器/笔记本就能跑，不依赖境外 CDN 或外部服务。

---

## 1. 新增服务端

目录：

```
server/
├── server.mjs     HTTP + WebSocket + SQLite
├── smoke.mjs      最小 smoke test
├── start.bat      Windows 启动
├── package.json   零依赖
└── README.md      部署说明
```

技术：

- Node.js 22.5+
- `node:http`
- `node:sqlite`（内置，无第三方）
- 手写最小 WebSocket
- 本地文件目录 / SQLite BLOB

没有 npm 依赖。

---

## 2. API

```text
GET    /api/health
GET    /api/v1/orgs/:orgId/snapshot
PUT    /api/v1/orgs/:orgId/snapshot

GET    /api/v1/files/:fileId
PUT    /api/v1/files/:fileId
DELETE /api/v1/files/:fileId

WS     /ws?org=:orgId&token=...
```

- 快照写 SQLite，`revision + 1`
- 写入后 WebSocket 广播 `snapshot`
- 文件 PUT 用原始 body，头部 `X-File-Name`，不解析 multipart
- 可选 `NEBULA_TOKEN`：设置后 API/WS 需要 `Authorization: Bearer`

---

## 3. 前端接入

组织工作台 → 概览 → **连接社团服务**：

1. 填服务地址（默认当前 origin）
2. 可选 token
3. `GET snapshot`
   - 404：把本地快照 `PUT` 上去
   - 200：用服务端快照
4. 打开 WebSocket
5. 之后所有 `save()` 走服务端，其他设备收到广播后刷新
6. 文件上传自动切到服务端 `/api/v1/files/:id`
7. 断开后回到本机模式

状态：

```text
本机存储 · 仅此浏览器
已连接社团服务
社团服务 · 重连中
```

---

## 4. 一键启动

```text
启动社团服务.bat
```

或：

```bash
node server/server.mjs
```

打开：

```
http://127.0.0.1:8787/
```

---

## 5. Docker

```bash
docker compose up -d
```

- `Dockerfile` 基于 `node:24-slim`
- `docker-compose.yml` 映射 `8787`
- 数据卷 `./server/data`

---

## 6. 验证

### smoke test

```bash
node server/smoke.mjs
```

结果：

```text
health ok
put ok {"ok":true,"revision":1}
get ok, revision 1
ws ok, revision 1
```

### 构建 / 语法

- `.\build\nebula.exe build demo.notes.txt -o dist\nebula.html`
- `node --check` 通过

### 数据 / C

- `node --test tests/model.test.mjs` 6/6
- `make test` 全部通过

---

## 7. 当前边界

- 单组织快照表，不是完整多租户
- 没有密码登录，只有可选 Bearer token
- 没有服务端角色校验
- 邀请码仍是客户端自包含码，没有服务端短码表
- 没有增量事件，WebSocket 广播完整快照
- 没有文件分片/断点续传
- 大团队/公网需换成对象存储、增量同步、反向代理和 HTTPS

---

## 8. 开源准备

- MIT
- 零 npm 依赖
- 无境外 CDN/外网强依赖
- 系统字体
- 合成 demo 数据
- Docker / 一键脚本
- 旧版本地模式仍可用

---

## 9. 后续

1. 登录 + 组织/角色服务端校验
2. 邀请码服务端短码 + hash + 撤销
3. 增量同步 / 事件表
4. 文件分片 / 对象存储 / 备份
5. 真实多人音视频：LiveKit + TURN
6. BYO-LLM Provider 适配层

---

## 10. 文件变更

新增：

```
server/server.mjs
server/smoke.mjs
server/start.bat
server/package.json
server/README.md
启动社团服务.bat
Dockerfile
docker-compose.yml
docs/architecture/stage-5-report.md
```

修改：

```
viewer/template.html
README.md
docs/基础说明.md
docs/ai-workflow.md
docs/architecture/README.md
.gitignore
```

未修改：

```
src/*.c
src/*.h
tests/test_core.c
shared/model.mjs
shared/storage.mjs
```
