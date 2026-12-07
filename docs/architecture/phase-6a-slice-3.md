# Phase 6A · Slice 3 报告：成员角色 / 移除 / 组织交接

> 日期：2026-12-07  
> 状态：**Slice 3 完成；Phase 6A 收尾**

---

## 1. 服务端新增

```text
POST   /api/orgs/:id/members/:memberId/role   { role: "admin" | "member" }
DELETE /api/orgs/:id/members/:memberId
POST   /api/orgs/:id/transfer                 { memberId }
```

规则：

- 只有 owner 能改角色/移除/交接
- 不能移除 owner
- 不能把 owner 改成普通角色
- 交接目标必须是已登录成员（有 `userId`）
- 交接后：
  - 原 owner → admin
  - 目标成员 → owner
  - 快照 `orgs[0].ownerId` 更新
  - `org_members` 同步
  - WebSocket 广播新快照

---

## 2. 前端窗口

“登录 / 组织”窗口新增 **成员管理**：

- 成员列表
- 角色标签：社长 / 管理员 / 成员
- 角色下拉
- 移除成员
- 移交社长
- 占位成员标记

只有 owner 能看到操作控件；服务端仍会二次校验。

---

## 3. 验证

```bash
node server/auth-smoke.mjs
```

覆盖：

1. 注册社长
2. 创建组织
3. 生成短邀请码
4. 注册成员
5. 短码加入
6. 普通成员 PUT 快照 403
7. 社长把成员提升为 admin
8. 社长把 owner 移交给该成员
9. 新 owner 移除原 owner

结果：

```text
auth/org/invite ok
```

前端：

- `node --check` 通过
- 构建通过
- C 测试通过
- 数据模型测试 6/6

---

## 4. 当前边界

- 没有邮件邀请/找回密码
- token 在 sessionStorage，不是 HttpOnly cookie
- 没有组织删除
- 没有审计日志
- 没有增量同步
- 没有 LiveKit/TURN
- BYO-LLM 未接

---

## 5. 下一步 Phase 6B

1. `events` 表
2. `revision` / `since` 增量拉取
3. WebSocket 推送事件，而不是整份快照
4. 客户端 operation queue / 冲突处理
5. 离线重连
