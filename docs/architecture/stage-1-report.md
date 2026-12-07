# Stage 1 报告：仓库清理与统一数据模型

> 日期：2026-12-07  
> 状态：**Stage 1 完成，可进入 Stage 2**  
> 原则：C 引擎不动，先在数据层把“组织协同”的地基打好。

---

## 1. 本阶段做了什么

### 1.1 清理环境强相关内容

- 删除 README、基础说明中的本机绝对路径（`C:\Users\...`）。
- 删除个人桌面快捷方式路径；快捷方式改为“可选，自行创建”。
- 文档中的命令统一改成相对仓库路径。
- 启动脚本继续使用 `%~dp0`，不写死盘符。
- 预览图、demo 数据、C 引擎保持不变。

### 1.2 新增统一数据模型

新增：

```
shared/model.mjs
```

覆盖：

- Organization
- Member（owner/admin/member）
- Department（秘书部/宣传部/项目组/自由社员）
- Channel（public/department/project/dm）
- Message（回复、@、附件、消息转任务/文件/星云）
- File（相对 `storageKey`、版本、权限、标签）
- Goal / Task（里程碑、负责人、状态、进度）
- LevelConfig（开关、等级分布、加分规则、每日上限）
- NebulaInvite（只含局部子图、权限、有效期、撤销）
- Snapshot 外壳 + `schemaVersion` + `migrateSnapshot`

### 1.3 新增存储适配层

新增：

```
shared/storage.mjs
```

- `LocalStorageAdapter`：单机/离线，JSON 快照 + `BroadcastChannel`
- `HttpStorageAdapter`：自托管后端 + WebSocket 的接口骨架
- `MemoryStorage`：测试用
- `createStorageAdapter()`：页面只依赖这个工厂

### 1.4 新增默认高校社团模板

`createDefaultOrg()` 预置：

- 3 个示例成员：社长、管理员（待指定）、自由社员（示例）
  - 后两者 `isPlaceholder=true`，初始化时可替换/删除
- 秘书部（资金/赞助/报销）
- 宣传部（内容/视觉/宣发）
- 项目/技术组
- 公告、全员大厅、部门频道、自由讨论
- 等级功能默认关闭，但预置 5 级与 5 条规则
- 非部门成员机制：`departmentIds=[]` 即自由社员

模板全部是数据，不写死社团名称。

### 1.5 新增测试

```
tests/model.test.mjs
```

覆盖 6 组：

1. 默认组织模板
2. 目标进度
3. 等级开关/加分/每日上限/升级
4. 局部星云只包含所选子树
5. 邀请码只保存局部快照
6. 本地存储适配器保存/加载/导入

---

## 2. 关键设计决策

### 2.1 为什么用 Snapshot，而不是每个页面各自 localStorage

- 一份快照可以整体备份/导入/迁移
- 本地模式与 HTTP 模式共用同一数据结构
- 后续接 SQLite/WebSocket 时，不需要重写页面模型

### 2.2 为什么所有实体都带 orgId

- 一套部署可服务多个社团
- 部门/频道/目标天然隔离
- 权限校验始终有组织上下文

### 2.3 为什么文件只存 storageKey

- 开源项目不能出现 `C:\Users\...`
- 本地、服务器、对象存储可以用同一套元数据
- 路径由 FileStore 解析，数据层保持可迁移

### 2.4 为什么等级默认关闭

- 不是每个社团都想 gamification
- 关闭时隐藏徽章/经验条，但保留数据
- 社长打开后可以完全自定义等级和规则

### 2.5 为什么局部邀请码必须在服务端二次裁剪

- 前端可以伪造节点
- 只靠前端过滤会泄露其他副星团/笔记
- 服务端必须重新执行 `selectSubgraph`

---

## 3. 与现有功能的关系

| 现有功能 | Stage 1 处理 |
|---|---|
| C 引擎 | 完全不动 |
| 3D 个人星云 | 不动；后续把副星团映射为邀请根 |
| 2D 群像蛛网 | 不动；后续节点可转 Task/星云节点 |
| 群像房间 | 暂不接新模型；Stage 4 再映射 |
| 本地存储 | 现有 `localStorage` 保留；Stage 2 逐步迁到 StorageAdapter |
| 导出 JSON | 后续可转为 Snapshot 的一部分 |
| AI 导出 | 不动；后续接 BYO-LLM |

> 本阶段是“地基 + 参考实现”，没有把所有页面强行改成新模型。  
> 这是刻意的：避免一次改爆现有可运行演示。

---

## 4. 验证方法

```bash
node --test tests/model.test.mjs
```

预期：

```
pass 6
fail 0
```

还验证了：

```bash
make test
```

C 引擎测试仍通过。

构建：

```bash
powershell -ExecutionPolicy Bypass -File build.ps1
```

生成的 `dist/nebula.html` 仍能打开。

---

## 5. 本阶段没有做的事

- 没有把新模型接进页面（Stage 2）
- 没有实现真实后端（Stage 5）
- 没有做文件上传/预览（Stage 3）
- 没有做 WebSocket 服务（Stage 5）
- 没有做等级 UI/目标 UI（Stage 2）
- 没有删除现有 localStorage 逻辑（避免破坏演示）

---

## 6. Stage 2 计划

1. 新增组织/成员/部门/频道管理页
2. 接入 `StorageAdapter`，页面不再直接写 localStorage
3. 等级开关 + 等级/规则编辑器
4. 目标/任务/进度面板
5. 页面右上角显示存储状态：
   - 本机存储
   - 未连接 · 本地缓存
   - 已连接社团服务
6. 保留现有 3D/2D 功能，不动 C 引擎

---

## 7. 文件清单

新增：

```
shared/model.mjs
shared/storage.mjs
tests/model.test.mjs
docs/architecture/data-model.md
docs/architecture/storage-interface.md
docs/architecture/stage-1-report.md
```

修改：

```
README.md
docs/基础说明.md
```

未修改：

```
src/*.c
src/*.h
tests/test_core.c
viewer/template.html
demo.notes.txt
demo-vault/
```
