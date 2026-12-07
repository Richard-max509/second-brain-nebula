# Phase 6A · Slice 2 报告：登录 / 组织窗口

> 日期：2026-12-07  
> 状态：**Slice 2 完成；下一步成员角色管理 UI / 增量同步**  
> 对应截图：`docs/preview-auth-org.png`

---

## 1. 新增界面

组织工作台右上角新增：

```text
登录 / 组织
```

打开“账号与组织”窗口：

### 未登录

- 服务地址（默认当前 origin 或 `http://127.0.0.1:8787`）
- 名字 / 密码
- 登录
- 注册并登录

### 已登录

- 当前用户
- 我的组织列表（含 owner/admin/member 角色）
- 进入组织
- 创建组织
- 输入 8 位邀请码加入
- 退出登录

### 邀请管理

- 角色：普通成员 / 管理员
- 有效期：1 天 / 7 天 / 30 天
- 使用次数
- 生成邀请码
- 显示明文码 + 短链接
- 邀请列表（hash 前缀、角色、使用次数、撤销状态）
- 撤销

---

## 2. 短链接

服务端：

```text
/j/ABCD1234
```

返回应用 `dist/nebula.html`。

前端读取：

```js
location.pathname.match(/^\/j\/([A-Za-z0-9]+)/)
```

自动：

1. 切到组织工作台
2. 打开登录窗口
3. 登录后自动用该短码加入组织
4. 切换为服务端组织快照
5. 打开 WebSocket

---

## 3. 会话与切换

- token 存 `sessionStorage`（关闭标签页失效）
- `Authorization: Bearer <token>`
- 进入组织：
  - `GET /api/v1/orgs/:id/snapshot`
  - 替换本地快照
  - `serverMode = true`
  - 打开 WebSocket
- 之后所有保存走服务端

---

## 4. 角色

- 组织列表显示角色
- 邀请码可指定 admin/member
- 服务端校验：owner/admin/member
- 普通成员写快照 403
- 只有 owner 能改角色（API 已就绪）

> 成员列表里的角色下拉 UI 还没接；当前在“我的组织”与邀请码里体现角色。

---

## 5. 验证

- 构建：`.\build\nebula.exe build demo.notes.txt -o dist\nebula.html`
- JS 语法：`node --check`
- 服务端 auth/org/invite：`node server/auth-smoke.mjs` 通过
- 短链接：`GET /j/ABCD1234` → 200
- UI：headless Edge 打开账号与组织窗口正常

---

## 6. 当前边界

- token 在 sessionStorage，不是 HttpOnly cookie
- 没有邮箱验证/找回密码
- 没有成员角色下拉 UI
- 没有组织交接 UI
- 邀请列表只显示 hash 前缀
- 没有增量同步
- 没有 LiveKit/TURN
- BYO-LLM 未接

---

## 7. 下一步

1. 成员角色下拉 + 移除成员
2. 组织交接
3. Phase 6B 增量同步
4. Phase 7 BYO-LLM + Context Pack
5. Phase 8 LiveKit + TURN

---

## 8. 文件变更

新增：

```
docs/architecture/phase-6a-slice-2.md
docs/preview-auth-org.png
```

修改：

```
viewer/template.html
README.md
docs/architecture/README.md
```
