# Stage 2 报告：组织工作台

> 日期：2026-12-07  
> 状态：**Stage 2 完成，可进入 Stage 3**  
> 目标：把组织、角色、部门、等级、目标/任务接进现有系统，同时不破坏 3D 星云和 2D 蛛网。

---

## 1. 本阶段做了什么

新增底部菜单第三项：

```
个人大脑  ·  群像大脑  ·  组织工作台
```

组织工作台包含四个页签：

1. **概览**
   - 成员数、部门数、目标数、任务完成数
   - 存储状态：`本机存储 · 仅此浏览器`
   - 导出/导入组织快照
   - 重置示例组织
   - 默认模板摘要

2. **成员 / 部门**
   - 修改组织名称
   - 添加成员：名字、管理员/普通成员、部门/非部门
   - 添加/改名/删除部门
   - 修改成员角色（社长不可改）
   - 修改成员部门；`departmentIds=[]` 自动视为非部门自由社员
   - 占位成员标记（管理员待指定、自由社员示例）

3. **等级规则**
   - 等级总开关
   - 自定义等级名称与 `minXp`
   - 自定义每条加分规则的分值与每日上限
   - 添加等级
   - 成员手动加分
   - 任务标记完成时，按 `task_done` 规则自动加分并升级
   - 等级关闭时隐藏徽章/经验条/加分按钮

4. **目标 / 任务**
   - 新建目标：名称、截止日期、负责人
   - 目标下新建任务
   - 任务状态：待开始 / 进行中 / 待审核 / 已完成
   - 自动进度条与延期风险
   - 删除目标/任务

---

## 2. 数据与存储

### 2.1 数据结构

Stage 2 UI 使用与 [统一数据模型](data-model.md) 一致的字段：

- `schemaVersion`
- `orgs`
- `members`
- `departments`
- `channels`（暂未展示，为 Stage 3 预留）
- `goals`
- `tasks`
- `levelConfigs`
- `messages` / `files` / `invites`（空数组，为后续阶段预留）

### 2.2 本地快照

- key：`nebula.org.v1`
- 位置：浏览器 `localStorage`
- 首次打开自动种子默认社团模板
- 导出：`nebula-org.json`
- 导入：校验 `orgs` 数组后覆盖
- 重置：恢复默认模板

### 2.3 与 `shared/storage.mjs` 的关系

Stage 2 的 UI 为了不破坏单文件构建，内置了一个**轻量 LocalStorage 适配器**（`load/save/export/import`），字段与 `shared/storage.mjs` 对齐。

这是**临时实现**：

- Stage 2 让页面先跑通
- Stage 5 接后端时，把内嵌 `load/save` 替换为 `shared/storage.mjs` 的 `HttpStorageAdapter`
- 不把 `localStorage` 散落在业务页面里

---

## 3. 权限

当前阶段是**本地演示身份**：

- 固定当前身份为社长
- 社长可改成员角色、部门、等级、目标、任务
- 管理员/普通成员角色已经建模，但还没有登录和多身份切换
- 真实权限校验必须等 Stage 5 服务端

页面只负责展示与交互，**不能把前端隐藏按钮当安全边界**。

---

## 4. 等级引擎

### 默认配置

- 默认关闭
- 5 级：新成员 / 参与者 / 骨干 / 核心 / 创始人
- 5 条规则：完成任务、上传文件、参与脑暴、资金/宣传任务、手动加分

### 当前实现

- `levelsEnabled` 开关
- 等级名称、`minXp` 可编辑
- 规则分值、每日上限可编辑
- 手动加分
- 任务完成时按 `task_done` 自动加分
- `levelForXp()` 根据 `minXp` 计算等级
- 每日上限字段已进入配置，但自动扣减/审计在 Stage 5 与后端一起做

---

## 5. 目标进度

当前公式：

```text
任务完成率 = 已完成任务 / 总任务
percent    = round(任务完成率 × 100)
risk       = 已过截止时间且 percent < 100
```

阶段 1 数据模型还支持“任务 70% + 里程碑 30%”；Stage 2 UI 先展示任务维度，里程碑编辑放到后续。

---

## 6. 文件变更

修改：

```
viewer/template.html
```

新增：

```
docs/preview-org-overview.png
docs/preview-org-members.png
docs/preview-org-levels.png
docs/preview-org-goals.png
docs/architecture/stage-2-report.md
```

未修改：

```
src/*.c
src/*.h
tests/test_core.c
shared/model.mjs
shared/storage.mjs
demo.notes.txt
demo-vault/
```

---

## 7. 验证

### 数据模型测试

```bash
node --test tests/model.test.mjs
```

结果：`pass 6 / fail 0`

### C 引擎

```bash
make test
```

结果：全部通过。

### UI

用 headless Edge 验证：

- 组织概览：成员 3、部门 3、目标 1、任务 1/3
- 成员/部门：添加成员、部门、角色选择、非部门显示
- 等级规则：开关、5 级编辑、5 条规则
- 目标/任务：迎新项目、3 个任务、33% 进度

截图见 `docs/preview-org-*.png`。

---

## 8. 本阶段没有做

- 登录 / 真实多身份鉴权
- 频道聊天（Stage 3）
- 文件仓库 / 上传 / 预览（Stage 3）
- 里程碑编辑器
- 等级审计日志 / 每日上限自动扣减
- 后端持久化 / WebSocket（Stage 5）
- 把 `shared/storage.mjs` 真正接到页面（Stage 5）

---

## 9. Stage 3 计划

1. 频道列表：全员 / 部门 / 项目 / 私聊
2. 消息流：发送、回复、@、公告置顶
3. 消息一键转任务 / 存文件仓库 / 沉淀星云
4. 文件仓库：目录、标签、上传、预览、版本
5. 本地 `BroadcastChannel` 同步；为 WebSocket 留接口
6. 仍然保持 C 引擎和现有 3D/2D 不动
