# Phase 6A · Slice 1 报告：服务端账号/组织/邀请码

> 日期：2026-12-07  
> 状态：**Slice 1 完成；Slice 2 登录/组织窗口待做**  
> 目标：先把服务端身份、角色、组织、短邀请码做成可验收 API。

---

## 1. 新增数据库表

```sql
users(id, name, password_hash, created_at)
sessions(token_hash, user_id, expires_at, created_at)
org_members(org_id, user_id, role, joined_at)
org_invites(code_hash, org_id, role, expires_at,
            max_uses, used_count, revoked, created_at)
```

密码：

- `scrypt` + 随机 salt
- 数据库只存 `salt:hash`
- 登录用 `timingSafeEqual`

会话：

- 随机 32 字节 token
- 数据库只存 SHA-256 hash
- 7 天过期

---

## 2. 新增 API

```text
POST /api/auth/register
POST /api/auth/login
GET  /api/auth/me
POST /api/auth/logout

GET  /api/orgs
POST /api/orgs

GET  /api/orgs/:id/members
POST /api/orgs/:id/members/:memberId/role

POST   /api/orgs/:id/invites
GET    /api/orgs/:id/invites
DELETE /api/orgs/:id/invites/:id

GET  /api/invites/:code
POST /api/invites/:code/join
```

短链接：

```text
/j/ABCD1234
```

当前已经由服务端返回 `dist/nebula.html`；前端读取路径并打开加入窗口是 Slice 2。

---

## 3. 角色

| 操作 | owner | admin | member |
|---|---|---|---|
| 读组织快照 | ✅ | ✅ | ✅ |
| 写组织快照 | ✅ | ✅ | ❌ |
| 生成/撤销邀请 | ✅ | ✅ | ❌ |
| 改成员角色 | ✅ | ❌ | ❌ |
| 创建组织 | ✅（登录用户） | — | — |
| 加入组织 | 通过短码 | 通过短码 | 通过短码 |

服务端校验角色，不是前端隐藏按钮。

---

## 4. 兼容

- 没有设置 `NEBULA_TOKEN` 且未登录时，旧本地模式仍按匿名 owner 放行
- 设置了 `NEBULA_TOKEN` 后，需要全局 token 或登录 session
- 当前前端还未接入登录窗口；Slice 2 会接入

---

## 5. 验证

启动：

```bash
node server/server.mjs
```

运行：

```bash
node server/auth-smoke.mjs
```

结果：

```text
auth/org/invite ok
```

覆盖：

1. 注册社长
2. 创建组织
3. 生成短期邀请码
4. 注册普通成员
5. 短码加入组织
6. 成员列表包含组织
7. 普通成员 PUT 快照返回 403
8. 社长把成员提升为 admin

旧 smoke：

```bash
node server/smoke.mjs
```

仍通过：health / snapshot / WebSocket / file。

---

## 6. 当前边界

- 还没有登录/组织窗口 UI（Slice 2）
- 短链接能打开 app，但还没自动弹出加入窗口（Slice 2）
- 邀请列表只返回 hash 前缀，不返回明文码（安全）
- 撤销按 hash id，不按明文码
- 没有邮箱验证/找回密码
- 没有组织交接 UI
- 没有增量同步（Phase 6B）
- 没有 LiveKit/TURN（Phase 8）

---

## 7. Slice 2 计划

1. 登录/注册弹窗
2. 创建组织/加入组织窗口
3. 组织切换
4. 成员角色管理
5. 邀请码生成/复制/撤销
6. 读取 `/j/:code` 自动打开加入窗口
7. 前端保存 `nebula.auth.token`（sessionStorage）
8. 连接服务时自动带 Bearer token

---

## 8. 文件变更

新增：

```
server/auth-smoke.mjs
docs/architecture/phase-6a-slice-1.md
```

修改：

```
server/server.mjs
server/package.json
server/README.md
```
