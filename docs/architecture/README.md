# 架构文档

当前处于 **Stage 5：轻量自托管服务（MVP）**。

- [统一数据模型](data-model.md)
- [存储接口层](storage-interface.md)
- [Stage 1 报告](stage-1-report.md)
- [Stage 2 报告](stage-2-report.md)
- [Stage 3 报告](stage-3-report.md)
- [Stage 4 报告](stage-4-report.md)
- [Stage 5 报告](stage-5-report.md)
- [Phase 6A Slice 1：账号/组织/邀请码](phase-6a-slice-1.md)
- [Phase 6A Slice 2：登录/组织窗口](phase-6a-slice-2.md)
- [Phase 6A Slice 3：成员角色/移除/交接](phase-6a-slice-3.md)

代码：

- `shared/model.mjs`：实体工厂、默认社团模板、等级/进度/局部星云规则
- `shared/storage.mjs`：LocalStorageAdapter / HttpStorageAdapter / MemoryStorage
- `tests/model.test.mjs`：零依赖 Node 测试

原则：

1. 内核普适，社团名称/部门/规则全部是数据。
2. 本地优先，后端可选。
3. 不存本机绝对路径。
4. AI 可选，无 AI 也能完整使用。
5. 局部星云邀请只导出所选子树，服务端二次裁剪。
