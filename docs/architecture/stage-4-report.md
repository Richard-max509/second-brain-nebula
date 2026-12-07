# Stage 4 报告：局部星云邀请码

> 日期：2026-12-07  
> 状态：**Stage 4 本地版完成，可进入 Stage 5**  
> 目标：只分享个人星云里的一个副星团/子星云，不泄露其他数据。

---

## 1. 新增功能

### 1.1 生成邀请码

- 选中一个副星团
- 右侧面板出现 **“生成局部邀请码”**
- 工具栏也有 **“邀请码”** 入口（用于导入）
- 可配置：
  - 权限：只读查看 / 允许合并新增
  - 有效期：1 天 / 7 天 / 30 天 / 长期
- 生成 `NEB1.<base64url>` 邀请码
- 可复制、撤销

### 1.2 导入邀请码

- 工具栏 **邀请码** → 粘贴 → 导入
- 校验：
  - 格式 `NEB1.`
  - 根节点必须是副星团
  - 除根节点外，所有节点必须属于该副星团
  - 禁止 `kind="brain"` / 其他 `kind="sub"` / 其他 `sub` 的节点
  - 越界连线拒绝
  - 过期拒绝
  - 已撤销拒绝
- 导入后：
  - 新增一个 `[共享] 原名称` 副星团
  - 笔记挂到该副星团下
  - 只读权限标记 `sharedReadonly=true`
  - 合并权限不标记只读
  - 页面刷新，数据持久化

![局部星云邀请](preview-invite.png)

---

## 2. 隐私设计

### 2.1 编码范围

```js
keep = 根副星团
     + 所有 sub === 根副星团 的笔记
     + 两端都在 keep 内的边
```

不包含：

- 大脑节点
- 其他副星团
- 其他笔记
- 用户未共享的数据

### 2.2 导入端二次校验

即使邀请码被手工篡改，导入端也会重新检查：

```text
root.kind === "sub"
每个 note.sub === root.i
没有 brain / 其他 sub
所有边两端都在子图内
```

不通过就拒绝，不写入。

### 2.3 撤销

- 本地撤销登记：`nebula.invites.v1`
- 同一浏览器再次导入会拒绝
- **跨设备撤销需要服务端**；当前是本地演示边界

---

## 3. 代码位置

修改：

```
viewer/template.html
```

关键函数：

```text
collectInviteGraph(rootId)   只取所选子树
makeInviteCode(...)          生成 NEB1 码
parseInviteCode(code)        校验 + 解析
importSharedGraph(payload)   新增共享副星团
revokeInviteCode()           本地撤销
```

面板按钮：

```text
#p-invite
#btn-invite
#invite-modal
```

---

## 4. 验证

- 构建：`.\build\nebula.exe build demo.notes.txt -o dist\nebula.html`
- JS 语法：`node --check`
- C 测试：`make test` 全部通过
- 数据模型测试：`node --test tests/model.test.mjs` 6/6
- UI：headless Edge 生成邀请码截图

手工验收步骤：

1. 选中“记忆”副星团
2. 点“生成局部邀请码”
3. 选只读/7 天
4. 生成并复制
5. 在另一个浏览器/清空本地后导入
6. 只出现 `[共享] 记忆`，不出现其他副星团

---

## 5. 当前边界

- 邀请码是自包含快照，不是服务端短码
- 撤销只对同一浏览器有效
- 只读是标记，尚未在 UI 层禁止编辑
- 没有合并冲突解决
- 没有加密；拿到码的人能看到该子图内容
- 大子图会导致邀请码很长
- 真实权限/撤销/审计要在 Stage 5 服务端做

---

## 6. Stage 5 计划

1. 轻量后端：Node + SQLite + 本地文件目录
2. WebSocket 实时同步
3. 登录/组织/角色服务端校验
4. 邀请码短码 + hash + 撤销 + 过期
5. 文件对象存储
6. Docker Compose、一键启动、开源文档

---

## 7. 文件变更

修改：

```
viewer/template.html
README.md
docs/基础说明.md
docs/ai-workflow.md
docs/architecture/README.md
```

新增：

```
docs/architecture/stage-4-report.md
docs/preview-invite.png
```

未修改：

```
src/*.c
src/*.h
tests/test_core.c
shared/model.mjs
shared/storage.mjs
```
