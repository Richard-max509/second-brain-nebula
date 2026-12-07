# 第二大脑 · 星云图（Nebula）

> 用 C 语言把 Markdown 笔记变成星云；中间是白色“大脑”，周围是**彩色副星团**（基础 20 个，可继续无限添加）。
>
> 快速上手、目录、边界：[基础说明](docs/基础说明.md)  
> 架构设计：[数据模型](docs/architecture/data-model.md) · [存储接口](docs/architecture/storage-interface.md) · [Stage 1](docs/architecture/stage-1-report.md) · [Stage 2](docs/architecture/stage-2-report.md) · [Stage 3](docs/architecture/stage-3-report.md) · [Stage 4](docs/architecture/stage-4-report.md) · [Stage 5](docs/architecture/stage-5-report.md)

![默认：大脑 + 彩色副星团](docs/preview.png)

## 这是什么

输入一个 Markdown 笔记目录（Obsidian vault 也可以），`nebula` 会：

1. Python 把笔记抽成 `notes.txt`（标题、路径、标签、摘要、双链）；
2. **C 引擎**读入、建图、算 PageRank、发现星团、做 3D 力导向布局；
3. 把结果写进一个单文件 HTML，双击就能在浏览器里浏览。

**默认打开的是“大脑模式”**：中间一颗白色大脑，周围 5 个彩色副星团（记忆、灵感、目标、未命名 ×2），0 篇笔记。  
左上角功能栏里的 **“示例云”** 按钮可以显示 / 隐藏 C 生成的 185 篇示例知识云——它只是演示数据，默认不干扰你。

浏览器里可以：

- 点击中间的**白色大脑**，添加可命名的**副星团**（基础 20 个，可继续加，没有上限）；
- 点击**彩色副星团**，在它下面**添加星星**、**重命名**、**导入内容**；
- 用左上角 **“星云导出”** 把整张星云整理成一份 Markdown，直接喂给 AI 做规划；
- 用左上角 **“导入文件”** 把本地 `.md` / `.txt` 批量变成星星（可以都放进“书籍”星云）；
- 把星图**导出成 JSON**，发给别人；别人用 **“导入星图”** 继续加分支；
- 一键**导出 PNG**，直接插进 PPT；
- 底部切换 **“个人大脑 / 群像大脑 / 组织工作台”**：群像大脑支持房间、成员栏、演示屏、弹幕和 2D 蛛网图；组织工作台支持成员/部门、等级、目标/任务、频道聊天和文件仓库。
- 个人星云支持 **局部邀请码**：只分享一个副星团，可设置只读/合并、有效期、撤销。

### 中心大脑与彩色副星团

星云正中间是一颗巨大的白色星团——**大脑**。它周围默认挂着 **20 个彩色副星团**（前 5 个是记忆、灵感、目标、未命名、**书籍**，其余为“未命名 6”…“未命名 20”）。

单击大脑 → 右侧面板 → “＋ 添加副星团”，输入名字即可继续增加，**没有上限**；单击彩色副星团 → “＋ 添加星星 / 重命名 / 导入内容”。副星团和星星都保存在浏览器本地，刷新后还在。

> 已经不是“小白点”了：每个副星团本身就是一团有色星云，里面可以继续长星星。  
> 原来的 12 个主题星团（“索引：人工智能”等）是示例知识云，默认隐藏，点左上角“示例云”才出现。

| 示例云（185 篇演示数据） | 副星团里加星 |
|---|---|
| ![示例云](docs/preview-demo.png) | ![加星](docs/preview-add.png) |

### 星云导出（喂给 AI 做规划）

左上角 **“星云导出”** 会弹出一个预览框，里面是 `nebula-ai-plan.md` 的完整内容，可以：

- 点 **“复制”**，直接粘贴给 ChatGPT / Claude / Kimi；
- 点 **“下载 .md”**，保存成文件。

内容包含：

- 给 AI 的任务说明（总结、找问题、两周计划、副星团调整建议）；
- 概览（大脑、副星团数量、星星数、连接数）；
- 每个副星团下的星星、标签、摘要、连接；
- 未归类的星和完整连接清单。

示例知识云不会混进去。

![星云导出](docs/preview-ai.png)

### 导入本地文件

左上角 **“导入文件”** 可以访问本地文件：

1. 选择目标副星团（默认是“书籍”）；
2. 多选 `.md` / `.txt` 文件；
3. 每个文件变成一颗星：标题取文件里的第一个 `# 标题`，摘要取正文前 160 字，标签自动识别 `#标签`；
4. 文件会归到你选的副星团下面，刷新后仍保留。

![导入文件](docs/preview-file.png)

---

## 群像大脑（本地演示版）

底部菜单可以在 **个人大脑** 和 **群像大脑** 之间切换。

群像大脑目前是一个**可演示的本地原型**：

- 创建房间 / 输入房间号加入，**人数上限可选 20 / 30 / 50（演示值，默认 30）**
- 顶部成员栏，显示当前成员和 `n/上限`
- 结束会议时可选保存整张蛛网：PNG / JSON / Markdown
- 左侧 1/3：
  - 上半：**演示屏**，可共享本机屏幕
  - 下半：**弹幕区**，成员可以发消息
- 右侧 2/3：**2D 蛛网头脑风暴**
  - 中心是“核心讨论点”
  - 可以无限加主分支和子分支
  - 点节点选中，双击加子分支
  - 支持拖动平移、滚轮缩放
- 底部控制：麦克风、摄像头、共享屏幕、字幕、实时翻译、离开房间

![群像大脑大厅](docs/preview-group-lobby.png)

![群像大脑房间](docs/preview-group-room.png)

![结束会议导出](docs/preview-group-end.png)

### 结束会议导出

点“离开房间”会弹出：

- **PNG 图片**：适合放 PPT / 群聊
- **JSON**：以后可以再导入
- **Markdown 大纲**：适合发给 AI / 归档

可以多选，也可以直接离开。浏览器可能会提示“允许多个下载”。

### 人数上限

房间创建时可选 20 / 30 / 50。这是**演示值**，真实稳定人数取决于部署：

- P2P：4–6 人
- SFU（LiveKit）：小服务器 30–50 人
- 100 人以上需要专门调优和带宽

所以不要把它当成“50 人一定不卡”的承诺。

### 演示边界（很重要）

这是一个**本地演示版**，不是完整的腾讯会议：

| 能力 | 现在 |
|---|---|
| 房间、成员栏、弹幕、蛛网图 | 多标签页通过 BroadcastChannel 同步 |
| 麦克风 / 摄像头 / 屏幕共享 | **只在本机预览**，不跨设备 |
| 字幕 | 浏览器 Web Speech API（Chrome/Edge） |
| 实时翻译 | 按钮已保留；需接入 DeepL/OpenAI 等 API |

真实多人（20–50 人）音视频需要 **WebRTC + SFU（LiveKit/mediasoup）+ TURN + 服务器**，不是单文件 HTML 能完成的。答辩时可以把这个表当成“已完成 / 下一步”来讲。

### 怎么演示多标签页同步

1. 用本地服务器打开（摄像头/屏幕共享也需要）：
   ```powershell
   cd second-brain-nebula
   python -m http.server 8000
   ```
2. 浏览器访问：
   ```
   http://localhost:8000/dist/nebula.html
   ```
3. 开两个标签页，都点底部 **群像大脑**，用同一个房间号加入。
4. 一个标签页发弹幕 / 加蛛网分支，另一个标签页会同步。

双击 `file://` 打开时，房间和蛛网图仍可用，但浏览器会拒绝摄像头、麦克风和屏幕共享。

> 说明：大脑和副星团是**浏览器端的组织层**，不进入 C 的 `notes.txt`；C 只负责底层的知识图谱。群像大脑同样不影响 C 引擎。

---

## 组织工作台（Stage 2）

底部第三个入口：**组织工作台**。

当前包含：

- **概览**：成员、部门、目标、任务统计；存储状态；组织快照导出/导入
- **成员 / 部门**：
  - 添加成员、管理员/普通成员
  - 非部门自由社员
  - 添加/改名/删除部门
  - 改角色、改部门、改组织名
- **等级规则**：
  - 等级总开关（默认关闭）
  - 自定义等级名称 / `minXp`
  - 自定义加分规则 / 每日上限
  - 手动加分；任务完成自动加分
- **目标 / 任务**：
  - 新建目标、截止日期
  - 任务状态：待开始 / 进行中 / 待审核 / 已完成
  - 自动进度、延期风险

![组织概览](docs/preview-org-overview.png)

| 成员/部门 | 等级规则 | 目标/任务 |
|---|---|---|
| ![成员](docs/preview-org-members.png) | ![等级](docs/preview-org-levels.png) | ![目标](docs/preview-org-goals.png) |

### 边界

- 当前身份固定为社长，用于演示权限界面；真实登录/鉴权在 Stage 5
- 数据保存在本机 `localStorage`，可导出 `nebula-org.json`
- 页面内嵌的轻量适配器是临时方案；Stage 5 接 `shared/storage.mjs` 的后端适配器
- 频道聊天、文件仓库在 Stage 3；真实服务端在 Stage 5

详细：[Stage 2 报告](docs/architecture/stage-2-report.md)

---

## 频道与文件仓库（Stage 3 本地版）

组织工作台新增两个页签：

### 频道 / 消息

- 频道：公告、全员大厅、秘书部、宣传部、项目/技术组、自由讨论
- 新建频道、切换、搜索
- 发送、回复引用、置顶
- 消息一键：**转任务 / 存文件 / 沉淀星云**
- 同浏览器多标签页 `BroadcastChannel` 同步

![频道消息](docs/preview-org-chat.png)

### 文件仓库

- 多文件上传
- 标签、可见范围
- 同名版本 +1，保留历史元数据
- 图片 / PDF / Markdown 预览
- 下载、删除、按名称/标签筛选
- 文件内容存 IndexedDB，元数据存本机快照

![文件仓库](docs/preview-org-files.png)

### 边界

- 没有 WebSocket 服务，仍是本地多标签同步
- 文件可见范围只记录，不做服务端强制校验
- 导出组织 JSON 只导出元数据，不包含文件二进制
- 大文件分片、断点续传、音视频消息在后续阶段

详细：[Stage 3 报告](docs/architecture/stage-3-report.md)

---

## 局部星云邀请码（Stage 4 本地版）

在个人星云选中一个副星团 → **“生成局部邀请码”**。

- 只包含该副星团 + 它的笔记，不包含大脑或其他副星团
- 权限：只读查看 / 允许合并新增
- 有效期：1 天 / 7 天 / 30 天 / 长期
- 生成 `NEB1.<base64url>` 码，可复制、撤销
- 对方用工具栏 **邀请码** 导入，会新增 `[共享] 原名称` 副星团

![局部星云邀请](docs/preview-invite.png)

### 边界

- 邀请码是自包含快照，不是服务端短码
- 撤销只对同一浏览器有效
- 只读目前是标记，UI 层还没有完全禁止编辑
- 没有加密；拿到码的人能看到该子图内容
- 真实撤销/短码/审计要等 Stage 5 服务端

详细：[Stage 4 报告](docs/architecture/stage-4-report.md)

---

## 轻量自托管服务（Stage 5 MVP）

零 npm 依赖，Node.js 22.5+：

```bash
node server/server.mjs
```

打开：

```
http://127.0.0.1:8787/
```

或双击：

```
启动社团服务.bat
```

组织工作台 → 概览 → **连接社团服务**：

- 快照存 SQLite
- 文件存 SQLite BLOB
- WebSocket 广播快照
- 可选 `NEBULA_TOKEN`
- Docker：`docker compose up -d`

数据目录：

```
server/data/nebula.db
```

### 边界

- 单组织快照，不是完整多租户
- 没有密码登录/角色服务端校验
- 邀请码仍是客户端自包含码
- WebSocket 广播完整快照，不是增量
- 公网部署需 HTTPS、反向代理、备份、限流

详细：[Stage 5 报告](docs/architecture/stage-5-report.md) · [服务端说明](server/README.md)

### Phase 6A 进行中

服务端已具备：

- 注册 / 登录 / 退出
- 组织创建 / 列出
- 服务端角色：owner / admin / member
- 短邀请码、有效期、使用次数、撤销
- `/j/:code` 短链接

组织工作台右上角 **“登录 / 组织”** 已接：

- 登录 / 注册
- 我的组织 / 切换
- 创建组织
- 短码加入
- 邀请码生成、复制、撤销
- 成员角色下拉、移除成员、移交社长

![登录与组织](docs/preview-auth-org.png)

明细：[Phase 6A Slice 1](docs/architecture/phase-6a-slice-1.md) · [Slice 2](docs/architecture/phase-6a-slice-2.md) · [Slice 3](docs/architecture/phase-6a-slice-3.md)

![大脑面板](docs/preview-brain.png)

---

## 分工：C 讲清楚，AI 负责其余

这个项目的定位是“**C 做引擎，AI 做表现层**”。

| 部分 | 谁做 | 你要能讲到什么程度 |
|---|---|---|
| `src/`：读数据、建图、PageRank、聚类、3D 布局、导出 | 你（AI 辅助，逐行审查） | 每个函数都能解释 |
| `tools/extract_notes.py`：Markdown → notes.txt | AI | 知道输入输出、怎么跑 |
| `viewer/template.html`：WebGL 星云、加星、导入导出 | AI | 知道接口、怎么验收、怎么演示 |
| README / 测试 / 演示脚本 | 一起 | 能讲设计取舍 |

C 部分只用了基础语法：结构体、数组、函数、循环、`fgets` / `sscanf` / `fprintf`、`math.h`。没有链表、哈希表、多线程、网络编程。

---

## 快速开始

### 直接看

双击 `dist/nebula.html` 可以看 3D 星云；但摄像头、屏幕共享和字幕会被浏览器拦截。

### Windows 一键启动（推荐）

双击项目根目录的：

```
启动星云.bat
```

或双击桌面上的 **“星云”** 快捷方式。它会：

1. 启动本地服务 `http://127.0.0.1:8000/`
2. 自动打开 `http://127.0.0.1:8000/dist/nebula.html`
3. 保持一个黑色控制台窗口；**关闭这个窗口就停止服务**

用这个方式打开，群像大脑的摄像头、屏幕共享、字幕才能拿到权限。

> 桌面快捷方式只在你自己的电脑上；别人 clone 仓库后双击 `启动星云.bat` 即可。

### 从源码构建（Windows，MinGW-w64 / MSYS2）

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1 -Run
```

它会编译 C、生成 `dist/nebula.html` 并打开浏览器。

只想编译：

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
.\build\nebula.exe build demo.notes.txt -o dist\nebula.html
start dist\nebula.html
```

### Linux / macOS

```bash
make
./build/nebula build demo.notes.txt -o dist/nebula.html
```

### 从自己的笔记库重新生成

需要 Python 3（只用于把 Markdown 抽成 notes.txt）：

```powershell
python tools/extract_notes.py "D:\Notes\YourVault" -o my.notes.txt
.\build\nebula.exe build my.notes.txt -o dist\my-brain.html
start dist\my-brain.html
```

支持的链接写法：`[[笔记名]]`、`[[笔记名|别名]]`、`[[笔记名#小节]]`、`[[子目录/笔记名]]`。

### 测试

```bash
make test
# 或
gcc -std=c17 -O2 -Isrc tests/test_core.c src/read.c src/graph.c src/layout.c src/util.c -o build/test_core.exe -lm
.\build\test_core.exe
```

数据模型/存储层（Node 18+，零依赖）：

```bash
node --test tests/model.test.mjs
```

测试覆盖：notes.txt 解析、邻接表、PageRank 范围、聚类、布局有限性 / 归一化 / 可复现；以及组织模板、目标进度、等级规则、局部星云邀请、存储适配器。

### 在线演示（可选，GitHub Pages）

仓库里的 `docs/index.html` 就是构建好的星云图。推到 GitHub 后：

1. 打开仓库 → **Settings** → **Pages**
2. Source 选 **Deploy from a branch**
3. Branch 选 **main**，Folder 选 **/docs**，Save
4. 等一两分钟，访问 `https://<你的用户名>.github.io/<仓库名>/`

`docs/.nojekyll` 已经放好，避免 Jekyll 处理静态文件。

---

## 数据流

```
Markdown 笔记
    │  tools/extract_notes.py（AI 生成，Python）
    ▼
notes.txt（行格式，C 只认这个）
    │  src/read.c
    ▼
图（数组 + 邻接表）
    │  src/graph.c：PageRank + 标签传播聚类
    ▼
3D 坐标
    │  src/layout.c：O(N²) 力导向
    ▼
JSON
    │  src/export.c
    ▼
viewer/template.html  ──注入数据──►  dist/nebula.html
```

### notes.txt 长这样

```
MINDWEAVE 1
TITLE demo-vault
NOTE 0
注意力机制
人工智能/注意力机制.md
人工智能,神经网络
这一篇整理注意力机制的要点……
NOTE 1
...
LINK 0 1
LINK 3 1
```

每个 `NOTE` 固定跟 4 行：标题、路径、标签、摘要。C 用 `fgets` 读行、`sscanf` 取编号，不需要写复杂解析器。

---

## C 引擎做了什么

### 1. 读数据（`src/read.c`）

`fgets` 逐行读，`NOTE n` 后面读 4 个字段。所有节点放在固定数组 `notes[MAX_NOTES]` 里，边放在 `edges[MAX_LINKS]` 里。

### 2. 建邻接表（`src/graph.c`）

用 CSR（压缩稀疏行）：

- `out_start[i]` 到 `out_start[i+1]` 是第 `i` 个点的出边在 `out_to[]` 里的区间；
- 无向图再建一份 `und_start / und_to`。

先数边数，再前缀和，最后填数组。全是数组和循环。

### 3. PageRank

标准迭代：`d = 0.85`，40 轮，悬挂节点均摊，最后归一到 0..1。它决定星星亮度和大小。

### 4. 星团发现（标签传播）

每个点看邻居里哪个标签最多，就改成那个标签；重复 50 轮或直到不变。小于 3 个点的簇不保留。每个星团用簇里 PageRank 最高的笔记标题命名。

### 5. 3D 布局（`src/layout.c`）

最直白的力导向：

- 两两排斥：`F = K_REP / d²`，`O(N²)`；
- 每条边像弹簧：`F = k(d - rest)`；
- 向心引力防止孤立点飞走；
- 速度 + 阻尼收敛；
- 最后把整体缩放到平均半径 40。

185 篇笔记 × 600 轮实测约 20–100 ms。

### 6. 导出（`src/export.c`）

拼 JSON、处理引号和 `< >`，再读 HTML 模板，把 `@@NEBULA_DATA@@` 替换掉。

---

## 加星与“协作”

### 加星

浏览器里点“＋ 加星”，或者选中一颗星后点“从这颗星延伸”。新星会：

- 挂到当前选中的星旁边（生成一条边）；
- 如果在副星团里添加，会继承副星团颜色，并归到该副星团下；
- 保存到浏览器 `localStorage`，刷新后仍在。

### 导出 / 导入（文件级协作）

- **导出**：把当前星图（包含你加的星）下载成 `nebula-graph.json`；
- **导入**：别人把他的 JSON 给你，你导入后按标题去重合并，继续加分支。

这**不是实时协作**，而是“**像合并代码一样合并想法**”：

1. A 生成自己的星图，加了几颗星，导出；
2. B 导入 A 的文件，看到 A 的星，继续加；
3. B 导出，A 再导入合并。

演示时两个窗口就能完成。优点是：不需要服务器、端口、账号，答辩现场最稳。

### 演示文稿

- **PNG**：导出当前视角（星点 + 标签，不含网页 UI），直接插进 PPT；
- 也可以把 `dist/nebula.html` 直接嵌进网页。

---

## 命令行

```
nebula build <notes.txt> [-o 输出.html] [-t 模板.html] [-i 迭代轮数] [-s 随机种子]
nebula scan  <notes.txt>
```

---

## 项目结构

```
nebula/
├── src/
│   ├── nebula.h        共享结构体与常量
│   ├── read.c          读 notes.txt
│   ├── graph.c         邻接表 + PageRank + 聚类
│   ├── layout.c        3D 力导向
│   ├── export.c        JSON + HTML 注入
│   ├── util.c          去空白 / JSON 转义 / 计时
│   └── main.c          命令行入口
├── tools/
│   └── extract_notes.py  Markdown → notes.txt
├── viewer/template.html  单文件 WebGL2 查看器
├── shared/               统一数据模型 + 存储适配层（Stage 1）
│   ├── model.mjs
│   └── storage.mjs
├── tests/
│   ├── test_core.c       C 单元测试
│   └── model.test.mjs    数据模型测试
├── demo-vault/           185 篇演示笔记
├── demo.notes.txt        生成好的数据，C 可直接构建
├── dist/nebula.html      生成好的星云图
├── docs/                 预览图 + 答辩文档 + 架构设计
├── build.ps1 / Makefile / CMakeLists.txt
├── 启动星云.bat          Windows 一键启动
└── README.md
```

---

## 限制与取舍

- `MAX_NOTES = 2048`、`MAX_LINKS = 8192`，超出要改 `src/nebula.h`；
- 副星团基础 20 个，之后可以无限添加；加多了会自动往外扩环；
- 布局是 `O(N²)`，为的是代码能看懂；几千篇以内够用，十万级要换八叉树；
- 加星存在浏览器本地，换电脑/清缓存会丢，重要内容请先“导出”；
- 群像大脑目前是本地演示；真实多人/账号/服务端在 Stage 5 落地；
- Stage 1 已定义统一数据模型与存储适配层；Stage 2 已接入组织工作台；Stage 3 已接入本地频道/文件仓库；后端/登录/真实文件权限还没落地；
- 模板路径默认 `viewer/template.html`，请在项目根目录运行，或用 `-t` 指定。

---

## 答辩

- C 代码逐函数讲解：[docs/c-code-guide.md](docs/c-code-guide.md)
- 面试 30 秒 / 3 分钟脚本与问答：[docs/interview-notes.md](docs/interview-notes.md)
- AI 使用说明与验收清单：[docs/ai-workflow.md](docs/ai-workflow.md)

## License

MIT
