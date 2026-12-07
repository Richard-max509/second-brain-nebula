# Stage 1 · 统一数据模型

> 目标：先把“组织协同”的通用内核定义清楚，再谈页面。
> 代码参考实现：[`shared/model.mjs`](../../shared/model.mjs)

---

## 1. 设计原则

1. **普适内核**：组织、部门、成员、角色、频道、消息、文件、目标、任务、等级配置、局部星云邀请码。社团名称、部门名称、业务规则全部是数据，不写进代码。
2. **多组织**：所有实体都带 `orgId`，一套部署可以服务多个社团。
3. **本地优先**：没有后端也能完整使用；本地快照可导出/导入。
4. **不存绝对路径**：文件只记录 `storageKey`，例如 `files/org_x/file_y`。
5. **可迁移**：`schemaVersion` + `migrateSnapshot()`，为后续字段变化留空间。
6. **AI 可选**：AI 是增强层，不是依赖；没有 AI 时所有流程可用。

---

## 2. 快照（Snapshot）外壳

整个组织的数据以一个 JSON 快照为单位：

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-07T12:00:00.000Z",
  "orgs": [],
  "members": [],
  "departments": [],
  "channels": [],
  "messages": [],
  "files": [],
  "goals": [],
  "tasks": [],
  "levelConfigs": [],
  "invites": [],
  "audit": []
}
```

实体关系：

```text
Org
 ├─ Member (owner/admin/member)
 ├─ Department (秘书部/宣传部/项目组/...)
 ├─ Channel (public/department/project/dm)
 │   └─ Message
 ├─ File
 ├─ Goal
 │   └─ Task
 ├─ LevelConfig
 └─ NebulaInvite (只含局部子图)
```

---

## 3. 实体定义

### 3.1 Organization

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `org_...` |
| `name` | string | 组织名，可改 |
| `slug` | string | URL/邀请用短名，可空 |
| `ownerId` | string | 社长 member id |
| `template` | string | `club-default` 等模板标识 |
| `settings.levelsEnabled` | boolean | 等级功能总开关 |
| `settings.timezone` | string | 默认 `Asia/Shanghai` |
| `settings.allowGuest` | boolean | 是否允许访客 |
| `createdAt` / `updatedAt` | ISO string | |

### 3.2 Member

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `mem_...` |
| `orgId` | string | |
| `name` | string | 显示名 |
| `role` | `owner/admin/member` | 权限角色 |
| `departmentIds` | string[] | 空数组 = 非部门成员/自由社员 |
| `isNonDepartment` | boolean | 派生字段，便于查询 |
| `avatarColor` | string | 头像色 |
| `status` | `active/disabled` | |
| `xp` / `level` | number | 等级关闭时也保留，但不展示 |
| `isPlaceholder` | boolean? | 模板占位成员，可在初始化时替换/删除 |
| `joinedAt` | ISO string | |

### 3.3 Department

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `dep_...` |
| `orgId` | string | |
| `name` | string | 可自由增删改 |
| `kind` | `finance/publicity/project/general` | 仅用于默认图标/模板，不写死权限 |
| `description` | string | |
| `color` | string | |
| `archived` | boolean | 软删除 |

### 3.4 Channel

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `ch_...` |
| `orgId` | string | |
| `name` | string | |
| `type` | `public/department/project/dm` | |
| `departmentId` / `projectId` | string/null | 关联部门/项目 |
| `memberIds` | string[] | 私聊成员；公开频道为空 |
| `visibility` | `org/department/members` | 可见范围 |
| `readOnly` | boolean | 公告频道 |
| `pinnedMessageIds` | string[] | 置顶 |
| `archived` | boolean | |

### 3.5 Message

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `msg_...` |
| `orgId` / `channelId` / `senderId` | string | |
| `text` | string | |
| `replyToId` | string/null | 回复引用 |
| `mentions` | `{type:"member"|"department", id}`[] | @成员/@部门 |
| `attachments` | string[] | fileId |
| `pinned` | boolean | |
| `source` | `user/import/system` | |
| `createdAt` / `editedAt` / `deletedAt` | ISO/null | 软删除 |

**一键转换**：
- 转任务：`text` → Task.title/description，`attachments` → Task.attachments。
- 存仓库：`attachments` → File 关联；无附件时保存为文本文件。
- 沉淀星云：`text` → 个人星云新节点，`nebulaRef` 指回消息。

### 3.6 File

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `file_...` |
| `orgId` | string | |
| `name` | string | 原名 |
| `storageKey` | string | **相对路径**，如 `files/org_1/file_2` |
| `mime` / `size` | string/number | |
| `version` / `previousVersionId` | number/string | 同名版本链 |
| `ownerId` | string | |
| `visibility` | `{scope, ids}` | `org/department/project/members` |
| `tags` | string[] | 资金/赞助/报销/物料/文案/换届 |
| `createdAt` | ISO | |

> 绝对路径、盘符、`C:\Users\...` 一律不进数据；由服务端/本地文件层解析。

### 3.7 Goal

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `goal_...` |
| `orgId` | string | |
| `title` / `description` | string | |
| `ownerId` | string | 负责人 |
| `departmentIds` / `memberIds` | string[] | 关联部门/非部门成员 |
| `startAt` / `dueAt` | ISO/null | |
| `milestones` | `{id,title,dueAt,done}`[] | 阶段 |
| `status` | `active/done/archived` | |

### 3.8 Task

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `task_...` |
| `orgId` / `goalId` | string | |
| `title` / `description` | string | |
| `assigneeIds` | string[] | |
| `priority` | `low/normal/high/urgent` | |
| `dueAt` | ISO/null | |
| `status` | `todo/doing/review/done` | |
| `attachments` | string[] | fileId |
| `nebulaRef` | object/null | 关联星云节点 |
| `createdBy` | string | |
| `completedAt` | ISO/null | |

### 3.9 LevelConfig

```json
{
  "orgId": "org_1",
  "enabled": false,
  "levels": [
    { "id": "lv1", "title": "新成员", "minXp": 0 },
    { "id": "lv2", "title": "参与者", "minXp": 100 }
  ],
  "rules": [
    { "action": "task_done", "points": 20, "dailyCap": 60, "requiresApproval": false },
    { "action": "manual", "points": 0, "dailyCap": null, "requiresApproval": true }
  ],
  "updatedAt": "2026-12-07T12:00:00.000Z"
}
```

- `enabled=false`：前端隐藏等级徽章、经验条、升级提示；数据保留。
- 等级数量、称号、区间、加分规则全部由社长/管理员配置。
- 计算规则：`applyXp(config, member, action, {todayXp})`；纯函数，便于测试。
- 手动加减分必须写 `audit` 记录。

### 3.10 NebulaInvite（局部星云邀请码）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | `inv_...` |
| `orgId` | string/null | 纯本地可空 |
| `ownerId` | string | 分享者 |
| `rootNodeId` | string | 选中的副星团/子星云根 |
| `scope` | `subtree` | 只允许局部 |
| `permission` | `read/merge` | 只读/允许合并新增 |
| `code` | string | 本地快照用；服务端只存 hash |
| `codeHash` | string/null | 服务端 |
| `revoked` | boolean | |
| `expiresAt` | ISO/null | |
| `snapshot` | `{nodes,edges,root}` | **只含所选子图** |
| `createdAt` | ISO | |

隐私约束（必须由服务端再次校验）：

- `snapshot.nodes` 只能包含 `rootNodeId` 及其 `sub`/`parentId` 后代。
- 不能包含大脑节点、其他副星团、其他笔记。
- `merge` 只允许把子图合并进自己的星云，不允许反向读取分享者其他数据。

---

## 4. 默认高校社团模板

`createDefaultOrg()` 生成：

- 3 个示例成员：
  - 社长（owner，真实用户）
  - 管理员（待指定，`isPlaceholder=true`，可替换/删除）
  - 自由社员（示例，`isPlaceholder=true`，`departmentIds=[]`）
- 3 个部门：
  - 秘书部（`finance`）：资金、赞助、报销对接
  - 宣传部（`publicity`）：内容、视觉、宣发
  - 项目/技术组（`project`）：项目、技术、产品
- 6 个频道：
  - 公告（只读）
  - 全员大厅
  - 秘书部
  - 宣传部
  - 项目/技术组
  - 自由讨论（非部门成员可加入）
- 等级配置默认 **关闭**，但预置 5 级和 5 条规则，社长打开即可用。

模板不是硬编码业务：

- 部门可以增删改。
- 频道可以增删改。
- 等级可以改名称/区间/规则。
- 其他组织可以复制模板后修改，不需要改代码。

---

## 5. 权限矩阵（Stage 1 约定）

| 操作 | 社长 | 管理员 | 普通成员 |
|---|---|---|---|
| 修改组织设置 | ✅ | ✅ | ❌ |
| 设置/撤销管理员 | ✅ | ❌ | ❌ |
| 组织交接 | ✅ | ❌ | ❌ |
| 管理部门/频道 | ✅ | ✅ | ❌ |
| 管理等级规则 | ✅ | ✅ | ❌ |
| 创建目标/任务 | ✅ | ✅ | ✅（可配置） |
| 审核任务/加分 | ✅ | ✅ | ❌ |
| 上传文件 | ✅ | ✅ | ✅（按频道/项目） |
| 生成局部星云邀请 | ✅ | ✅ | ✅（仅自己的星云） |
| 查看他人未共享星云 | ❌ | ❌ | ❌ |

> 权限最终由服务端校验；前端隐藏按钮只是体验，不是安全边界。

---

## 6. 进度计算

`computeGoalProgress(goal, tasks)`：

- 有任务 + 有里程碑：`任务完成率 × 0.7 + 里程碑完成率 × 0.3`
- 只有任务：任务完成率
- 只有里程碑：里程碑完成率
- 过期且 <100%：`risk = "overdue"`

返回：

```json
{
  "percent": 50,
  "total": 2,
  "done": 1,
  "taskRatio": 0.5,
  "milestoneRatio": null,
  "risk": null
}
```

---

## 7. 与现有星云/蛛网的映射

| 现有概念 | 新模型 |
|---|---|
| 个人星云 `nodes[]` | 仍是前端 3D 数据；`sub` 指向副星团 |
| 副星团 | 局部邀请的 `rootNodeId` |
| 群像蛛网节点 | 可转 `Task`（`nebulaRef` 指回）或星云节点 |
| 群像房间 | 未来映射到 `Channel(type=project)` + 临时会话 |
| 导出 JSON | 可转为 `Snapshot` 的一部分 |

Stage 1 只定义映射，不改现有渲染。

---

## 8. 不变量

1. 所有实体 `id` 全局唯一。
2. 所有实体 `orgId` 必须指向存在的组织。
3. `ownerId` 必须存在且 role=owner。
4. `storageKey` 不能是绝对路径，不能含盘符。
5. `NebulaInvite.snapshot` 不能包含未共享节点。
6. 软删除用 `deletedAt`/`archived`，不要物理删除历史。
7. 所有时间 ISO 8601 UTC。
8. 修改必须更新 `updatedAt`；服务端维护 `revision`。

---

## 9. 迁移

```js
migrateSnapshot(snapshot)
```

- 缺字段补空数组。
- 旧版本 `schemaVersion` 升级。
- 未来字段变更在 `migrateSnapshot` 内做，不散落在页面里。

---

## 10. 下一步（Stage 2）

- 把 `shared/model.mjs` 接入实际页面。
- 组织创建/成员/部门/频道 CRUD。
- 等级开关与规则编辑器。
- 目标/任务进度面板。
- 所有写操作通过 StorageAdapter，禁止页面直接写 localStorage。
