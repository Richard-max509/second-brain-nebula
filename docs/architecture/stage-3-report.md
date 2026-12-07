# Stage 3 报告：频道聊天与文件仓库

> 日期：2026-12-07  
> 状态：**Stage 3 本地版完成，可进入 Stage 4**  
> 目标：把“沟通 → 协作/沉淀”的链路先跑通，同时不接外网、不破坏 3D/2D。

---

## 1. 新增功能

### 1.1 频道 / 消息

- 频道列表：
  - `#公告`
  - `#全员大厅`
  - `#秘书部`
  - `#宣传部`
  - `#项目/技术组`
  - `#自由讨论`
- 新建公开频道
- 切换频道
- 发送消息
- 回复引用
- 置顶 / 取消置顶
- 搜索当前频道消息
- 消息操作：
  - **转任务**：自动进入“收件箱”目标，生成任务
  - **存文件**：把消息变成 Markdown 文件，写入文件仓库
  - **沉淀星云**：调用现有个人星云 `addImportedFiles()`，生成一颗星，页面刷新

### 1.2 文件仓库

- 上传文件（多选）
- 存到 **IndexedDB**，不是 localStorage
- 元数据写入组织快照
- 标签：赞助 / 报销 / 物料 / 宣传 / 换届等
- 可见范围：全员 / 部门 / 指定成员（Stage 3 只记录，不强制）
- 同名文件自动版本 +1，保留 `previousVersionId`
- 预览：
  - 图片：`img`
  - PDF：`iframe`
  - Markdown / 文本：`pre`
  - 其他：下载链接
- 下载、删除
- 按文件名/标签筛选

### 1.3 同步

- 同浏览器多标签：`BroadcastChannel("nebula.org.sync")`
- 发送完整组织快照（本地演示够用）
- 文件二进制通过共享 IndexedDB 读取
- 为 Stage 5 WebSocket 留出相同事件模型

---

## 2. 数据映射

| 界面 | 数据 |
|---|---|
| 频道 | `channels[]` |
| 消息 | `messages[]` |
| 文件元数据 | `files[]` |
| 文件内容 | IndexedDB `nebula.org.files` |
| 转任务 | `goals[]` + `tasks[]` |
| 沉淀星云 | 现有个人星云 localStorage（通过 `NEBULA.addImportedFiles`） |

文件只记录：

```text
storageKey = "idb://<fileId>"
```

不存本机绝对路径。

---

## 3. 关键实现

### 3.1 IndexedDB

- DB：`nebula.org.files`
- Store：`files`
- key：`fileId`
- value：`Blob`
- 元数据仍进 `nebula.org.v1` 快照

这样：

- 不会把大文件塞进 localStorage
- 导出组织 JSON 时只导出元数据
- 文件内容需要单独备份/服务端对象存储

### 3.2 BroadcastChannel

```js
channel.postMessage({ type: "state", from: tabId, state })
```

收到后：

```js
if (data.from !== tabId) {
  state = data.state;
  if (org-mode) render();
}
```

这是本地演示同步，不是服务端实时协作。

### 3.3 消息转任务

```text
message.text → task.title / description
message.attachments → task.attachments
message.sender → description 来源
```

没有目标时自动建“收件箱”目标。

### 3.4 消息沉淀星云

调用：

```js
NEBULA.addImportedFiles([{ name: "群像消息.md", text: "# ..." }], subId)
```

复用现有“导入文件 → 星星”的能力，避免重写星云。

---

## 4. 验证

### 构建

```bash
.\build\nebula.exe build demo.notes.txt -o dist\nebula.html
```

### JS 语法

从构建 HTML 提取最后一个 `<script>`：

```bash
node --check _check.js
```

### C 测试

```bash
make test
```

### UI

headless Edge 验证：

- 频道列表、两条消息、回复、置顶、操作按钮
- 文件列表、版本 v2、标签、可见范围、预览/下载/删除按钮

截图：

- `docs/preview-org-chat.png`
- `docs/preview-org-files.png`

---

## 5. 本阶段刻意没做

- 真实 WebSocket 服务（Stage 5）
- 频道权限的服务端校验
- 文件可见范围强制校验
- 大文件分片 / 断点续传
- 视频/音频消息
- 消息 @ 自动补全
- 历史分页（当前最多显示 200 条）
- 文件内容随组织 JSON 一起导出（只导出元数据）

---

## 6. Stage 4 计划

1. 个人星图局部星云邀请码
2. 邀请码配置：范围、只读/合并、有效期、撤销
3. 局部快照导入/合并
4. 蛛网节点一键转任务/星云节点
5. 打通“群像讨论 → 个人星云”的正式闭环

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
docs/architecture/stage-3-report.md
docs/preview-org-chat.png
docs/preview-org-files.png
```

未修改：

```
src/*.c
src/*.h
tests/test_core.c
shared/model.mjs
shared/storage.mjs
```
