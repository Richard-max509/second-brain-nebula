# C 代码讲解手册

> 目标：答辩时你能指着任意一个函数，用 C 基础语法讲清楚它在干什么。
> 建议顺序：先看“数据长什么样”，再按 `read → graph → layout → export` 走一遍。

---

## 0. 一句话总览

C 程序只做五件事：

```
读 notes.txt  →  建图  →  算 PageRank / 分星团  →  算 3D 坐标  →  写 JSON / HTML
   read.c        graph.c        graph.c              layout.c        export.c
```

没有链表、哈希表、多线程、网络。所有数据都在固定大小的全局数组里。

---

## 1. 数据长什么样

`src/nebula.h`：

```c
#define MAX_NOTES 2048

typedef struct {
    int   id;
    char  title[192];
    char  path[256];
    char  tags[192];
    char  excerpt[640];
    float x, y, z;
    float pr;        /* PageRank 0..1 */
    int   degree;    /* 连接数 */
    int   cluster;   /* 星团编号，-1 表示未归类 */
} Note;

extern Note notes[MAX_NOTES];
extern int  note_count;

typedef struct { int from; int to; } Edge;
extern Edge edges[MAX_LINKS];
extern int  edge_count;
```

**为什么用固定数组？**

- 课程只教到基础，固定数组最直观；
- 节点、边、JSON、HTML 模板都放在固定数组里，整个 C 部分没有动态分配；
- 缺点是有上限，超过 `MAX_NOTES` 会报错。README 里写清楚了这个取舍。

**节点编号 = 数组下标**。`notes[3]` 就是编号 3 的笔记；`edges[i].from` 存的就是这个下标。

---

## 2. read.c：把文本读进数组

文件格式：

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
```

核心代码：

```c
while (fgets(line, sizeof(line), f)) {
    if (strncmp(line, "NOTE ", 5) == 0) {
        sscanf(line + 5, "%d", &id);
        Note *n = &notes[note_count];
        read_field(f, n->title,   TITLE_MAX);
        read_field(f, n->path,    PATH_MAX);
        read_field(f, n->tags,    TAGS_MAX);
        read_field(f, n->excerpt, EXCERPT_MAX);
        note_count++;
    } else if (strncmp(line, "LINK ", 5) == 0) {
        sscanf(line + 5, "%d %d", &a, &b);
        edges[edge_count].from = a;
        edges[edge_count].to   = b;
        edge_count++;
    }
}
```

可以这样讲：

- `fgets` 一次读一行，`trim` 去掉换行；
- `strncmp` 判断这一行是什么类型；
- `sscanf` 从字符串里取整数；
- `NOTE n` 后面固定 4 行，所以连续读 4 次；
- 读完检查编号是否连续，防止文件损坏。

**追问：为什么要固定 4 行，不用 JSON？**
答：C 基础里写 JSON 解析器要很多状态机代码；固定行格式让 C 侧只有 `fgets` + `sscanf`，Python 侧负责复杂解析。这是有意的分工。

---

## 3. graph.c 之一：邻接表（CSR）

目标：知道每个点连着谁。

用两个数组：

```c
int out_start[MAX_NOTES + 1];
int out_to[MAX_LINKS];
```

第 `i` 个点的邻居是 `out_to[out_start[i]]` 到 `out_to[out_start[i+1] - 1]`。

小例子：边 0→1、0→2、1→2

```
out_start = [0, 2, 3, 3]
out_to    = [1, 2, 2]
```

**三步**：

1. 数每个点出边数，存到 `out_start[i+1]`；
2. 前缀和：`out_start[i] += out_start[i-1]`；
3. 复制一份游标，把 `out_to` 填进去。

无向图再建一份 `und_start / und_to`，每条边填两次（a→b 和 b→a）。

**追问：为什么不用 `int adj[N][N]`？**
答：二维数组是 `N²` 个 int，2048 篇就是 16MB 且浪费；CSR 只存实际存在的边。

---

## 4. graph.c 之二：PageRank

直觉：一个点被越多“重要的点”指向，它就越重要。

```c
rank[i] = 1.0 / N;

for (iter = 0; iter < 40; iter++) {
    /* 没有出边的点，把权重平均分给所有人 */
    dangling = sum(rank[i] for out_degree(i) == 0);

    for (i = 0; i < N; i++)
        next[i] = (1 - d) / N + d * dangling / N;

    for (i = 0; i < N; i++) {
        share = d * rank[i] / out_degree(i);
        for (每条 i 的出边 i->j)
            next[j] += share;
    }

    rank = next;
}
```

- `d = 0.85` 是阻尼系数；
- 40 轮足够收敛；
- 最后除以最大值，归一到 0..1，给前端当亮度。

**追问：为什么不用“连接数”当重要性？**
答：连接数会被“什么都链”的 hub 刷高；PageRank 会递归地降低低质量节点的权重。

---

## 5. graph.c 之三：星团（标签传播）

```c
label[i] = i;                 /* 一开始每个点自成一团 */

重复 50 轮：
    for 每个点 i:
        看所有邻居的 label
        找出出现次数最多的 label
        如果它和当前 label 不同，就改过去
    如果这一轮没人改，提前结束
```

- 邻居多、连得紧的点会慢慢“同化”成一个簇；
- 小于 3 个点的簇不保留（避免孤立点各成一团）；
- 每个簇用 PageRank 最高的笔记标题命名。

**追问：为什么不用 K-means / Louvain？**
答：K-means 要指定 K、要算距离；Louvain 代码长。LPA 只用邻居投票，几十行，稀疏图上够用。

**追问：LPA 会不会全图变一团？**
答：可能。所以加了 50 轮上限、小于 3 个点过滤、以及“平票取编号小的”规则，保证结果稳定。

---

## 6. layout.c：3D 力导向

三种力：

1. **斥力**：任意两点互相推开，`F = K_REP / d²`；
2. **弹簧**：每条边把两端拉近，`F = k(d - rest)`；
3. **向心**：`F = -K_GRAV * 坐标`，防止孤立点飞走。

然后：

```c
速度 = (速度 + 力 * 0.08 * alpha) * 阻尼;
限制最大速度;
坐标 += 速度;
```

- `alpha` 从 1 慢慢降到 0.08，前期大步、后期微调；
- 每轮把整体挪回原点；
- 最后算平均半径，缩放到 40。

复杂度：两两斥力是 `O(N²)`。185 篇 × 600 轮约几千万次运算，C 里 20–100ms。

**追问：O(N²) 不是很慢吗？**
答：是，但 2000 篇以内可以接受；这个项目的目标是“代码能讲清楚”。十万级会换八叉树 Barnes-Hut，复杂度 `O(N log N)`，这也是 README 里的后续优化。

**追问：为什么每次打开的星图一样？**
答：`srand(seed)` 固定种子，遍历顺序固定，所以坐标可复现。用户会对空间位置形成记忆。

---

## 7. export.c：JSON + HTML

- `jputs`：往一个大的 `char json_buf[]` 末尾追加字符串；
- `jint` / `jfloat2` / `jfloat5`：用 `snprintf` 把数字变成字符串，再追加；
- `json_escape`：处理 `"`、`\`、换行、`< >`（防止 `</script>` 截断 HTML）；
- `inject_html`：`fopen` 模板读进静态数组，`strstr` 找 `@@NEBULA_DATA@@`，分三段 `fwrite`（前缀 + JSON + 后缀）。

**追问：为什么坐标要 `%.2f`？**
答：减小文件体积；两位小数对 3D 显示足够。

---

## 8. main.c：流程

```c
read_notes(path);
build_adjacency();
compute_pagerank();
detect_clusters();
name_clusters();
layout_notes(600, 1);
export_json();
inject_html(template, out);
```

`scan` 只跑到 `name_clusters`，用于快速看统计。

---

## 9. 五分钟讲稿

> 这个项目用 C 实现了一个知识图谱引擎。
>
> 输入是 Python 抽好的 `notes.txt`：每篇笔记 4 行，分别是标题、路径、标签、摘要，最后是双链。
>
> C 里第一步用 `fgets` 读文件，把节点放进 `notes[]` 数组，边放进 `edges[]`。
>
> 第二步建 CSR 邻接表：先数每个点的边数，前缀和得到起始位置，再把边填进去。
>
> 第三步算 PageRank：迭代 40 轮，被重要节点指向的节点得分更高，最后归一到 0..1，决定星星亮度。
>
> 第四步用标签传播分星团：每个点看邻居里哪个标签最多，迭代到稳定，小于 3 个点的簇过滤掉。
>
> 第五步做 3D 布局：点与点相斥、边像弹簧、再加向心引力，用速度和阻尼收敛。这里是 `O(N²)`，185 篇笔记 600 轮大约几十毫秒；如果数据量大，下一步会换八叉树。
>
> 最后把坐标、PageRank、星团写成 JSON，替换 HTML 模板里的占位符，得到一个可以双击打开的星云图。
>
> 浏览器端是 AI 辅助生成的 WebGL 查看器，我在上面加了“加星、星云导出、导入文件、PNG”这些交互。

---

## 10. 可能被追问的点

| 问题 | 回答要点 |
|---|---|
| 为什么用固定数组？ | 基础语法、无内存泄漏；有上限，已写明 |
| 超过 2048 篇怎么办？ | 改 `MAX_NOTES`，或换动态数组/八叉树 |
| 为什么 PageRank 要 40 轮？ | 经验值，实测已收敛；可以改成误差判断 |
| 为什么要处理悬挂节点？ | 否则权重会凭空消失，总和不再为 1 |
| LPA 的平票怎么处理？ | 取编号小的，保证确定性 |
| 布局会卡死吗？ | 有最大速度、阻尼、迭代上限 |
| JSON 里的 `<` 为什么要转义？ | 防止 `</script>` 提前结束脚本 |
| 加星的数据存在哪？ | 浏览器 localStorage；导出 JSON 可带走 |
| 多人能同时编辑吗？ | 不做实时；用导出/导入做异步合并 |
| 代码是 AI 写的吗？ | 架构、数据格式、验收标准是我定的；AI 生成后我审查、重写、测试，C 部分我能逐行讲 |

---

## 11. 自己动手改一改（答辩加分）

- 把 `MAX_NOTES` 改小，观察报错；
- 改 `K_REP`，看星团散开/聚拢；
- 改 `iterations`，看布局收敛；
- 改 `alpha` 的衰减速度；
- 加一个 `nebula stats` 命令，输出每个星团的人数。

能现场改、能解释结果，比背稿更有说服力。
