# 第二大脑星云：全部 C 代码

> 这是 `src/` 下 7 个 C 文件 + `tests/test_core.c` 的完整内容。
> 编译：`gcc -std=c17 -O2 -Isrc src/*.c -o build/nebula.exe -lm`

## 目录

- `src/nebula.h`
- `src/util.c`
- `src/read.c`
- `src/graph.c`
- `src/layout.c`
- `src/export.c`
- `src/main.c`
- `tests/test_core.c`

---

## `src/nebula.h`

```c
/* nebula.h -- 第二大脑星云：全部共享数据与函数声明
 *
 * 这个项目的 C 部分只使用 C 语言基础语法：
 *   数组、结构体、函数、循环、fgets / sscanf / fprintf、math.h。
 * 没有链表、没有手写哈希表、没有多线程。
 */
#ifndef NEBULA_H
#define NEBULA_H

#define MAX_NOTES    2048   /* 最多支持多少篇笔记 */
#define MAX_LINKS    8192   /* 最多支持多少条双链 */
#define MAX_CLUSTERS 64     /* 最多保留多少个星团 */

#define TITLE_MAX    192
#define PATH_MAX     256
#define TAGS_MAX     192
#define EXCERPT_MAX  640

/* 一个节点 = 一条笔记 = 一颗星 */
typedef struct {
    int   id;                       /* 0, 1, 2 ...，与数组下标一致 */
    char  title[TITLE_MAX];         /* 标题 */
    char  path[PATH_MAX];           /* 相对路径，展示用 */
    char  tags[TAGS_MAX];           /* "人工智能,神经网络" */
    char  excerpt[EXCERPT_MAX];     /* 摘要，展示用 */

    float x, y, z;                  /* 布局后的三维坐标 */
    float pr;                       /* PageRank，归一到 0..1 */
    int   degree;                   /* 连接数 */
    int   cluster;                  /* 星团编号，-1 表示未归类 */
} Note;

/* 一条有向边：from -> to */
typedef struct {
    int from;
    int to;
} Edge;

/* 全局数据（为了少用指针，直接开固定大小的数组） */
extern Note  notes[MAX_NOTES];
extern int   note_count;

extern Edge  edges[MAX_LINKS];
extern int   edge_count;

extern char  graph_title[128];

/* 邻接表：CSR 形式，用两个数组表示 */
extern int out_start[MAX_NOTES + 1];   /* 出边：out_to[out_start[i] .. out_start[i+1]) */
extern int out_to[MAX_LINKS];

extern int und_start[MAX_NOTES + 1];   /* 无向边，用于聚类和布局 */
extern int und_to[MAX_LINKS * 2];

/* 星团 */
extern int  cluster_count;
extern char cluster_label[MAX_CLUSTERS][TITLE_MAX];
extern int  cluster_size[MAX_CLUSTERS];

/* ---------- 各模块的函数 ---------- */

/* read.c */
int  read_notes(const char *path);

/* graph.c */
void build_adjacency(void);
void compute_pagerank(void);
void detect_clusters(void);
void name_clusters(void);

/* layout.c */
void layout_notes(int iterations, unsigned int seed);

/* export.c */
void        export_json(void);
const char *json_text(void);
int         json_size(void);
int         inject_html(const char *template_path, const char *out_path);

/* util.c */
void   trim(char *s);
void   json_escape(char *dst, int cap, const char *src);
void   die(const char *msg);
double now_sec(void);
int    make_dir_for(const char *path);

#endif /* NEBULA_H */
```

---

## `src/util.c`

```c
/* util.c -- 小工具：去空白、JSON 转义、报错、计时、建目录 */
#include "nebula.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifdef _WIN32
#include <direct.h>
#else
#include <sys/stat.h>
#endif

/* 去掉行尾的换行/空格，以及行首空格 */
void trim(char *s) {
    int n = (int)strlen(s);
    int i = 0;

    while (n > 0) {
        char c = s[n - 1];
        if (c == '\n' || c == '\r' || c == ' ' || c == '\t') {
            s[--n] = '\0';
        } else {
            break;
        }
    }
    while (s[i] == ' ' || s[i] == '\t') {
        i++;
    }
    if (i > 0) {
        memmove(s, s + i, strlen(s + i) + 1);
    }
}

/* 把字符串写进 JSON，处理引号、反斜杠、控制字符和 < > */
void json_escape(char *dst, int cap, const char *src) {
    int out = 0;
    int i;

    for (i = 0; src[i] != '\0' && out < cap - 8; i++) {
        unsigned char c = (unsigned char)src[i];

        if (c == '"' || c == '\\') {
            dst[out++] = '\\';
            dst[out++] = (char)c;
        } else if (c == '\n') {
            dst[out++] = '\\';
            dst[out++] = 'n';
        } else if (c == '\r') {
            dst[out++] = '\\';
            dst[out++] = 'r';
        } else if (c == '\t') {
            dst[out++] = '\\';
            dst[out++] = 't';
        } else if (c == '<' || c == '>') {
            /* 防止 </script> 把 HTML 截断 */
            out += snprintf(dst + out, (size_t)(cap - out), "\\u%04x", c);
        } else if (c < 0x20) {
            out += snprintf(dst + out, (size_t)(cap - out), "\\u%04x", c);
        } else {
            dst[out++] = (char)c;
        }
    }
    dst[out] = '\0';
}

void die(const char *msg) {
    fprintf(stderr, "错误: %s\n", msg);
    exit(1);
}

/* 程序运行了多久（秒），用 CPU 时间，够用了 */
double now_sec(void) {
    return (double)clock() / (double)CLOCKS_PER_SEC;
}

/* 为输出文件创建父目录，例如 dist/nebula.html -> 创建 dist */
int make_dir_for(const char *path) {
    char dir[512];
    int i;
    int last = -1;

    snprintf(dir, sizeof(dir), "%s", path);

    for (i = 0; dir[i] != '\0'; i++) {
        if (dir[i] == '/' || dir[i] == '\\') {
            last = i;
        }
    }
    if (last <= 0) {
        return 1; /* 没有目录部分，直接写当前目录 */
    }

    dir[last] = '\0';

#ifdef _WIN32
    _mkdir(dir);
#else
    mkdir(dir, 0755);
#endif
    return 1;
}
```

---

## `src/read.c`

```c
/* read.c -- 读取 notes.txt
 *
 * 文件由 Python 的 extract_notes.py 生成，格式非常简单：
 *
 *   MINDWEAVE 1
 *   TITLE demo-vault
 *   NOTE 0
 *   注意力机制
 *   人工智能/注意力机制.md
 *   人工智能,神经网络
 *   摘要……
 *   NOTE 1
 *   ...
 *   LINK 0 1
 *   LINK 3 1
 *
 * 每个 NOTE 后面固定跟 4 行：标题、路径、标签、摘要。
 * 这样 C 这边只需要 fgets + sscanf，不需要写复杂的解析器。
 */
#include "nebula.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

Note notes[MAX_NOTES];
int  note_count = 0;

Edge edges[MAX_LINKS];
int  edge_count = 0;

char graph_title[128] = "vault";

/* 读一行，去掉行尾换行；返回 0 表示文件结束 */
static int read_line(FILE *f, char *buf, int cap) {
    if (fgets(buf, cap, f) == NULL) {
        return 0;
    }
    trim(buf);
    return 1;
}

/* 读一个字段，读不到就报错；字段超长时截断，避免撑爆数组 */
static void read_field(FILE *f, char *dst, int cap) {
    char tmp[1024];
    size_t n;
    if (!read_line(f, tmp, sizeof(tmp))) {
        die("notes.txt 不完整（字段缺失）");
    }
    n = strlen(tmp);
    if (n >= (size_t)cap) {
        n = (size_t)cap - 1;
    }
    memcpy(dst, tmp, n);
    dst[n] = '\0';
}

int read_notes(const char *path) {
    FILE *f;
    char line[1024];

    f = fopen(path, "r");
    if (f == NULL) {
        die("打不开 notes.txt，请检查路径");
    }

    if (!read_line(f, line, sizeof(line)) || strncmp(line, "MINDWEAVE", 9) != 0) {
        fclose(f);
        die("notes.txt 格式不对：缺少 MINDWEAVE 头");
    }

    while (read_line(f, line, sizeof(line))) {
        if (strncmp(line, "TITLE ", 6) == 0) {
            snprintf(graph_title, sizeof(graph_title), "%.100s", line + 6);
        } else if (strncmp(line, "NOTE ", 5) == 0) {
            int id = 0;
            Note *n;

            if (sscanf(line + 5, "%d", &id) != 1) {
                fclose(f);
                die("notes.txt 格式不对：NOTE 缺少编号");
            }
            if (note_count >= MAX_NOTES) {
                fclose(f);
                die("笔记数量超过 MAX_NOTES，请调大 src/nebula.h 里的上限");
            }
            if (id != note_count) {
                fclose(f);
                die("notes.txt 格式不对：NOTE 编号必须从 0 开始连续递增");
            }

            n = &notes[note_count];
            memset(n, 0, sizeof(*n));
            n->id = id;
            n->cluster = -1;
            n->pr = 0.0f;

            read_field(f, n->title, TITLE_MAX);
            read_field(f, n->path, PATH_MAX);
            read_field(f, n->tags, TAGS_MAX);
            read_field(f, n->excerpt, EXCERPT_MAX);

            note_count++;
        } else if (strncmp(line, "LINK ", 5) == 0) {
            int a = 0, b = 0;

            if (sscanf(line + 5, "%d %d", &a, &b) != 2) {
                fclose(f);
                die("notes.txt 格式不对：LINK 需要两个编号");
            }
            if (edge_count >= MAX_LINKS) {
                fclose(f);
                die("链接数量超过 MAX_LINKS，请调大 src/nebula.h 里的上限");
            }
            edges[edge_count].from = a;
            edges[edge_count].to = b;
            edge_count++;
        }
        /* 其他行（空行等）直接忽略 */
    }

    fclose(f);

    if (note_count == 0) {
        die("notes.txt 里没有 NOTE");
    }
    if (edge_count > 0) {
        for (int i = 0; i < edge_count; i++) {
            if (edges[i].from < 0 || edges[i].from >= note_count ||
                edges[i].to < 0 || edges[i].to >= note_count) {
                die("notes.txt 里有一条 LINK 指向了不存在的笔记");
            }
        }
    }

    return note_count;
}
```

---

## `src/graph.c`

```c
/* graph.c -- 建邻接表、PageRank、星团发现
 *
 * 全部用数组完成：
 *   - CSR 邻接表用 out_start / out_to 两个数组表示
 *   - PageRank 用两个 float 数组来回倒
 *   - 聚类用最简单的“标签传播”：每个点看邻居里哪个标签最多
 */
#include "nebula.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int out_start[MAX_NOTES + 1];
int out_to[MAX_LINKS];

int und_start[MAX_NOTES + 1];
int und_to[MAX_LINKS * 2];

int  cluster_count = 0;
char cluster_label[MAX_CLUSTERS][TITLE_MAX];
int  cluster_size[MAX_CLUSTERS];

/* ================= 邻接表 ================= */

void build_adjacency(void) {
    int i;
    int cursor[MAX_NOTES + 1];

    for (i = 0; i <= note_count; i++) {
        out_start[i] = 0;
        und_start[i] = 0;
    }

    /* 先数每个点有多少条边 */
    for (i = 0; i < edge_count; i++) {
        int a = edges[i].from;
        int b = edges[i].to;
        out_start[a + 1]++;
        und_start[a + 1]++;
        und_start[b + 1]++;
    }

    /* 前缀和，变成起始位置 */
    for (i = 1; i <= note_count; i++) {
        out_start[i] += out_start[i - 1];
        und_start[i] += und_start[i - 1];
    }

    /* 复制一份游标，逐个填边 */
    for (i = 0; i <= note_count; i++) {
        cursor[i] = out_start[i];
    }
    for (i = 0; i < edge_count; i++) {
        int a = edges[i].from;
        out_to[cursor[a]++] = edges[i].to;
    }

    for (i = 0; i <= note_count; i++) {
        cursor[i] = und_start[i];
    }
    for (i = 0; i < edge_count; i++) {
        int a = edges[i].from;
        int b = edges[i].to;
        und_to[cursor[a]++] = b;
        und_to[cursor[b]++] = a;
    }

    /* 顺便算一下每个点的连接数 */
    for (i = 0; i < note_count; i++) {
        notes[i].degree = und_start[i + 1] - und_start[i];
    }
}

/* ================= PageRank ================= */

void compute_pagerank(void) {
    static float rank[MAX_NOTES];
    static float next[MAX_NOTES];
    const float d = 0.85f;
    int i, e, iter;
    float max_rank = 0.0f;

    for (i = 0; i < note_count; i++) {
        rank[i] = 1.0f / (float)note_count;
    }

    for (iter = 0; iter < 40; iter++) {
        float dangling = 0.0f;

        /* 没有任何出边的点，把它的权重平均分给所有人 */
        for (i = 0; i < note_count; i++) {
            if (out_start[i + 1] == out_start[i]) {
                dangling += rank[i];
            }
        }

        for (i = 0; i < note_count; i++) {
            next[i] = (1.0f - d) / (float)note_count + d * dangling / (float)note_count;
        }

        for (i = 0; i < note_count; i++) {
            int begin = out_start[i];
            int end = out_start[i + 1];
            int out_degree = end - begin;
            float share;

            if (out_degree == 0) {
                continue;
            }
            share = d * rank[i] / (float)out_degree;
            for (e = begin; e < end; e++) {
                next[out_to[e]] += share;
            }
        }

        for (i = 0; i < note_count; i++) {
            rank[i] = next[i];
        }
    }

    /* 归一到 0..1，方便前端决定星星大小 */
    for (i = 0; i < note_count; i++) {
        if (rank[i] > max_rank) {
            max_rank = rank[i];
        }
    }
    if (max_rank <= 0.0f) {
        max_rank = 1.0f;
    }
    for (i = 0; i < note_count; i++) {
        notes[i].pr = rank[i] / max_rank;
    }
}

/* ================= 星团发现 ================= */

void detect_clusters(void) {
    static int label[MAX_NOTES];
    static int size[MAX_NOTES];
    static int remap[MAX_NOTES];
    int i, k, t, iter;
    int changed = 1;

    for (i = 0; i < note_count; i++) {
        label[i] = i; /* 一开始每个点自成一团 */
        size[i] = 0;
        remap[i] = -1;
    }

    for (iter = 0; iter < 50 && changed; iter++) {
        changed = 0;

        for (i = 0; i < note_count; i++) {
            int begin = und_start[i];
            int end = und_start[i + 1];
            int best = label[i];
            int best_count = 0;

            if (begin == end) {
                continue; /* 孤立点不参与投票 */
            }

            /* 对每个邻居标签，数一数它出现了几次 */
            for (k = begin; k < end; k++) {
                int l = label[und_to[k]];
                int count = 0;

                for (t = begin; t < end; t++) {
                    if (label[und_to[t]] == l) {
                        count++;
                    }
                }

                if (count > best_count || (count == best_count && l < best)) {
                    best = l;
                    best_count = count;
                }
            }

            if (best_count > 0 && best != label[i]) {
                label[i] = best;
                changed = 1;
            }
        }
    }

    /* 统计每个簇的大小 */
    for (i = 0; i < note_count; i++) {
        size[label[i]]++;
    }

    /* 小于 3 个点的簇不保留；其余重新编号 */
    cluster_count = 0;
    for (i = 0; i < MAX_CLUSTERS; i++) {
        cluster_size[i] = 0;
        cluster_label[i][0] = '\0';
    }

    for (i = 0; i < note_count; i++) {
        int l = label[i];

        if (size[l] < 3) {
            notes[i].cluster = -1;
            continue;
        }
        if (remap[l] == -1) {
            if (cluster_count < MAX_CLUSTERS) {
                remap[l] = cluster_count;
                cluster_count++;
            } else {
                remap[l] = -2; /* 星团太多，放弃这个 */
            }
        }
        notes[i].cluster = (remap[l] >= 0) ? remap[l] : -1;
    }

    for (i = 0; i < note_count; i++) {
        if (notes[i].cluster >= 0) {
            cluster_size[notes[i].cluster]++;
        }
    }
}

/* 用簇里 PageRank 最高的笔记标题给星团命名 */
void name_clusters(void) {
    int c, i;

    for (c = 0; c < cluster_count; c++) {
        int best = -1;
        for (i = 0; i < note_count; i++) {
            if (notes[i].cluster != c) {
                continue;
            }
            if (best == -1 || notes[i].pr > notes[best].pr) {
                best = i;
            }
        }
        if (best >= 0) {
            snprintf(cluster_label[c], TITLE_MAX, "%s", notes[best].title);
        } else {
            snprintf(cluster_label[c], TITLE_MAX, "星团 %d", c);
        }
    }
}
```

---

## `src/layout.c`

```c
/* layout.c -- 把图铺到三维空间
 *
 * 这里用最直观的“力导向”：
 *   1. 每个点都排斥其他点（两两计算，O(N²)）
 *   2. 每条边像弹簧，把两端拉近
 *   3. 再加一点向心引力，防止孤立点飞走
 *   4. 用速度 + 阻尼慢慢收敛
 *
 * 185 篇笔记 × 600 轮，大约几千万次浮点运算，C 里很快。
 * 数据量很大时可以换成八叉树（见 README 的“后续优化”）。
 */
#include "nebula.h"

#include <math.h>
#include <stdlib.h>

#define K_REP       140.0f   /* 斥力强度 */
#define K_SPRING    0.12f    /* 弹簧强度 */
#define LINK_REST   4.0f     /* 弹簧自然长度 */
#define K_GRAV      0.03f    /* 向心引力 */
#define DAMP        0.86f    /* 阻尼 */
#define VMAX        6.0f     /* 最大速度 */
#define WORLD_R     40.0f    /* 最终布局的平均半径 */

static float px[MAX_NOTES];
static float py[MAX_NOTES];
static float pz[MAX_NOTES];
static float vx[MAX_NOTES];
static float vy[MAX_NOTES];
static float vz[MAX_NOTES];
static float fx[MAX_NOTES];
static float fy[MAX_NOTES];
static float fz[MAX_NOTES];

static float rnd01(void) {
    return (float)rand() / (float)RAND_MAX;
}

void layout_notes(int iterations, unsigned int seed) {
    static float ccx[MAX_CLUSTERS];
    static float ccy[MAX_CLUSTERS];
    static float ccz[MAX_CLUSTERS];
    int i, j, e, iter;
    int c;
    float cx = 0.0f, cy = 0.0f, cz = 0.0f;
    float sum = 0.0f;
    float rms, scale;

    if (iterations < 1) {
        iterations = 1;
    }
    srand(seed);

    /* ---- 1. 初始位置：每个星团放在一个圆盘上的位置 ---- */
    for (c = 0; c < cluster_count; c++) {
        float angle = (float)c * 2.399963f; /* 黄金角，点会散得很开 */
        float radius = 18.0f + 55.0f * sqrtf((float)(c + 1) / (float)cluster_count);
        ccx[c] = cosf(angle) * radius;
        ccz[c] = sinf(angle) * radius;
        ccy[c] = (rnd01() - 0.5f) * 30.0f;
    }

    for (i = 0; i < note_count; i++) {
        if (notes[i].cluster >= 0 && notes[i].cluster < cluster_count) {
            c = notes[i].cluster;
            px[i] = ccx[c] + (rnd01() - 0.5f) * 10.0f;
            py[i] = ccy[c] + (rnd01() - 0.5f) * 10.0f;
            pz[i] = ccz[c] + (rnd01() - 0.5f) * 10.0f;
        } else {
            /* 未归类的点散在外围 */
            float theta = rnd01() * 6.2831853f;
            float u = rnd01() * 2.0f - 1.0f;
            float r = sqrtf(1.0f - u * u);
            float radius = 50.0f + rnd01() * 35.0f;
            px[i] = r * cosf(theta) * radius;
            py[i] = u * radius;
            pz[i] = r * sinf(theta) * radius;
        }
        vx[i] = vy[i] = vz[i] = 0.0f;
    }

    /* ---- 2. 迭代 ---- */
    for (iter = 0; iter < iterations; iter++) {
        float alpha = 1.0f - 0.92f * (float)iter / (float)iterations;

        for (i = 0; i < note_count; i++) {
            fx[i] = fy[i] = fz[i] = 0.0f;
        }

        /* 2.1 两两排斥 */
        for (i = 0; i < note_count; i++) {
            for (j = i + 1; j < note_count; j++) {
                float dx = px[j] - px[i];
                float dy = py[j] - py[i];
                float dz = pz[j] - pz[i];
                float d2 = dx * dx + dy * dy + dz * dz + 0.01f;
                float f = K_REP / d2;

                fx[i] -= dx * f;
                fy[i] -= dy * f;
                fz[i] -= dz * f;
                fx[j] += dx * f;
                fy[j] += dy * f;
                fz[j] += dz * f;
            }
        }

        /* 2.2 每条边像弹簧 */
        for (e = 0; e < edge_count; e++) {
            int a = edges[e].from;
            int b = edges[e].to;
            float dx = px[b] - px[a];
            float dy = py[b] - py[a];
            float dz = pz[b] - pz[a];
            float d = sqrtf(dx * dx + dy * dy + dz * dz) + 0.001f;
            float mag = K_SPRING * (d - LINK_REST);
            float ux = dx / d;
            float uy = dy / d;
            float uz = dz / d;

            fx[a] += ux * mag;
            fy[a] += uy * mag;
            fz[a] += uz * mag;
            fx[b] -= ux * mag;
            fy[b] -= uy * mag;
            fz[b] -= uz * mag;
        }

        /* 2.3 向心引力 + 积分 */
        cx = cy = cz = 0.0f;
        for (i = 0; i < note_count; i++) {
            float speed;

            fx[i] -= px[i] * K_GRAV;
            fy[i] -= py[i] * K_GRAV;
            fz[i] -= pz[i] * K_GRAV;

            vx[i] = (vx[i] + fx[i] * 0.08f * alpha) * DAMP;
            vy[i] = (vy[i] + fy[i] * 0.08f * alpha) * DAMP;
            vz[i] = (vz[i] + fz[i] * 0.08f * alpha) * DAMP;

            speed = sqrtf(vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i]);
            if (speed > VMAX) {
                float s = VMAX / speed;
                vx[i] *= s;
                vy[i] *= s;
                vz[i] *= s;
            }

            px[i] += vx[i];
            py[i] += vy[i];
            pz[i] += vz[i];

            cx += px[i];
            cy += py[i];
            cz += pz[i];
        }

        /* 每轮把整体挪回原点，避免慢慢漂走 */
        cx /= (float)note_count;
        cy /= (float)note_count;
        cz /= (float)note_count;
        for (i = 0; i < note_count; i++) {
            px[i] -= cx;
            py[i] -= cy;
            pz[i] -= cz;
        }
    }

    /* ---- 3. 归一到固定大小，方便前端调参 ---- */
    cx = cy = cz = 0.0f;
    for (i = 0; i < note_count; i++) {
        cx += px[i];
        cy += py[i];
        cz += pz[i];
    }
    cx /= (float)note_count;
    cy /= (float)note_count;
    cz /= (float)note_count;

    for (i = 0; i < note_count; i++) {
        float dx = px[i] - cx;
        float dy = py[i] - cy;
        float dz = pz[i] - cz;
        sum += dx * dx + dy * dy + dz * dz;
    }
    rms = sqrtf(sum / (float)note_count);
    scale = (rms > 0.0001f) ? (WORLD_R / rms) : 1.0f;

    for (i = 0; i < note_count; i++) {
        notes[i].x = (px[i] - cx) * scale;
        notes[i].y = (py[i] - cy) * scale;
        notes[i].z = (pz[i] - cz) * scale;
    }
}
```

---

## `src/export.c`

```c
/* export.c -- 把结果写成 JSON，并塞进 HTML 模板
 *
 * 这里刻意不用可变参数（va_list）和 malloc：
 *   - JSON 拼进一个固定的 char 数组
 *   - 模板读进一个固定的 char 数组
 * 这样 C 部分只剩：数组、字符串函数、snprintf、fread/fwrite。
 */
#include "nebula.h"

#include <stdio.h>
#include <string.h>

/* 2 MB 的静态缓冲区，足够几百篇笔记 */
static char json_buf[2 * 1024 * 1024];
static int  json_len = 0;

/* 往 JSON 缓冲区追加一个字符串 */
static void jputs(const char *s) {
    int n = (int)strlen(s);
    if (json_len + n >= (int)sizeof(json_buf)) {
        die("JSON 太大，请调大 export.c 里的 json_buf");
    }
    memcpy(json_buf + json_len, s, (size_t)n);
    json_len += n;
    json_buf[json_len] = '\0';
}

static void jint(int v) {
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%d", v);
    jputs(tmp);
}

static void jfloat2(float v) {
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%.2f", v);
    jputs(tmp);
}

static void jfloat5(float v) {
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%.5f", v);
    jputs(tmp);
}

static void jstring(const char *s) {
    char escaped[4096];
    json_escape(escaped, sizeof(escaped), s);
    jputs("\"");
    jputs(escaped);
    jputs("\"");
}

/* 把 "人工智能,神经网络" 变成 ["人工智能","神经网络"]，最多 4 个 */
static void jtags(const char *tags) {
    char tmp[TAGS_MAX];
    char *p;
    int first = 1;
    int count = 0;

    snprintf(tmp, sizeof(tmp), "%s", tags);
    p = tmp;

    jputs("[");
    while (*p != '\0' && count < 4) {
        char *comma = strchr(p, ',');
        if (comma != NULL) {
            *comma = '\0';
        }
        trim(p);
        if (*p != '\0') {
            if (!first) {
                jputs(",");
            }
            jstring(p);
            first = 0;
            count++;
        }
        if (comma == NULL) {
            break;
        }
        p = comma + 1;
    }
    jputs("]");
}

void export_json(void) {
    int i;

    json_len = 0;
    json_buf[0] = '\0';

    jputs("{\"meta\":{\"vault\":");
    jstring(graph_title);
    jputs(",\"nodes\":");
    jint(note_count);
    jputs(",\"edges\":");
    jint(edge_count);
    jputs(",\"clusters\":");
    jint(cluster_count);
    jputs("},\"clusters\":[");

    for (i = 0; i < cluster_count; i++) {
        if (i > 0) {
            jputs(",");
        }
        jputs("{\"id\":");
        jint(i);
        jputs(",\"label\":");
        jstring(cluster_label[i]);
        jputs(",\"count\":");
        jint(cluster_size[i]);
        jputs("}");
    }

    jputs("],\"nodes\":[");

    for (i = 0; i < note_count; i++) {
        Note *n = &notes[i];

        if (i > 0) {
            jputs(",");
        }
        jputs("{\"i\":");
        jint(n->id);
        jputs(",\"t\":");
        jstring(n->title);
        jputs(",\"c\":");
        jint(n->cluster);
        jputs(",\"p\":");
        jfloat5(n->pr);
        jputs(",\"d\":");
        jint(n->degree);
        jputs(",\"x\":");
        jfloat2(n->x);
        jputs(",\"y\":");
        jfloat2(n->y);
        jputs(",\"z\":");
        jfloat2(n->z);
        jputs(",\"g\":");
        jtags(n->tags);
        jputs(",\"u\":");
        jstring(n->path);
        if (n->excerpt[0] != '\0') {
            jputs(",\"s\":");
            jstring(n->excerpt);
        }
        jputs("}");
    }

    jputs("],\"edges\":[");
    for (i = 0; i < edge_count; i++) {
        if (i > 0) {
            jputs(",");
        }
        jputs("[");
        jint(edges[i].from);
        jputs(",");
        jint(edges[i].to);
        jputs(",1.00]");
    }
    jputs("]}");
}

const char *json_text(void) {
    return json_buf;
}

int json_size(void) {
    return json_len;
}

/* 读模板，找到 @@NEBULA_DATA@@，替换成 JSON，写输出文件 */
int inject_html(const char *template_path, const char *out_path) {
    static char template_buf[1024 * 1024];
    FILE *f;
    FILE *out;
    char *pos;
    long size;
    const char *token = "@@NEBULA_DATA@@";

    f = fopen(template_path, "rb");
    if (f == NULL) {
        fprintf(stderr, "错误: 打不开模板 %s\n", template_path);
        return 0;
    }

    fseek(f, 0, SEEK_END);
    size = ftell(f);
    fseek(f, 0, SEEK_SET);

    if (size <= 0 || size >= (long)sizeof(template_buf)) {
        fclose(f);
        fprintf(stderr, "错误: 模板太大或为空\n");
        return 0;
    }
    if (fread(template_buf, 1, (size_t)size, f) != (size_t)size) {
        fclose(f);
        die("读取模板失败");
    }
    template_buf[size] = '\0';
    fclose(f);

    pos = strstr(template_buf, token);
    if (pos == NULL) {
        fprintf(stderr, "错误: 模板里没有 %s 占位符\n", token);
        return 0;
    }

    make_dir_for(out_path);

    out = fopen(out_path, "wb");
    if (out == NULL) {
        fprintf(stderr, "错误: 写不了输出文件 %s\n", out_path);
        return 0;
    }

    fwrite(template_buf, 1, (size_t)(pos - template_buf), out);
    fwrite(json_buf, 1, (size_t)json_len, out);
    fputs(pos + strlen(token), out);

    fclose(out);
    return 1;
}
```

---

## `src/main.c`

```c
/* main.c -- 命令行入口
 *
 * 用法：
 *   nebula build build/notes.txt -o dist/nebula.html
 *   nebula scan  build/notes.txt
 *
 * 流程：读数据 -> 建图 -> PageRank -> 聚类 -> 3D 布局 -> 输出 HTML
 */
#include "nebula.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#include <windows.h>
#endif

static void usage(void) {
    printf("用法:\n");
    printf("  nebula build <notes.txt> [-o 输出.html] [-t 模板.html] [-i 迭代轮数] [-s 随机种子]\n");
    printf("  nebula scan  <notes.txt>\n");
    printf("\n");
    printf("示例:\n");
    printf("  nebula build build/notes.txt -o dist/nebula.html\n");
}

static void print_top_notes(void) {
    static int used[MAX_NOTES];
    int k, i;

    for (i = 0; i < note_count; i++) {
        used[i] = 0;
    }

    printf("PageRank 最高的笔记:\n");
    for (k = 0; k < 5; k++) {
        int best = -1;
        for (i = 0; i < note_count; i++) {
            if (used[i]) {
                continue;
            }
            if (best == -1 || notes[i].pr > notes[best].pr) {
                best = i;
            }
        }
        if (best == -1) {
            break;
        }
        used[best] = 1;
        printf("  %d. %s   (pr %.2f, 连接 %d)\n", k + 1, notes[best].title,
               notes[best].pr, notes[best].degree);
    }
}

int main(int argc, char **argv) {
    const char *cmd;
    const char *notes_path;
    const char *out_path = "dist/nebula.html";
    const char *template_path = "viewer/template.html";
    int iterations = 600;
    unsigned int seed = 1;
    int i;
    double t0, t1, t2, t3;

#ifdef _WIN32
    SetConsoleOutputCP(CP_UTF8);
#endif

    if (argc < 2) {
        usage();
        return 0;
    }

    cmd = argv[1];
    if (strcmp(cmd, "help") == 0 || strcmp(cmd, "-h") == 0 || strcmp(cmd, "--help") == 0) {
        usage();
        return 0;
    }

    if (strcmp(cmd, "build") != 0 && strcmp(cmd, "scan") != 0) {
        usage();
        return 1;
    }
    if (argc < 3) {
        usage();
        return 1;
    }
    notes_path = argv[2];

    for (i = 3; i < argc; i++) {
        if (strcmp(argv[i], "-o") == 0 && i + 1 < argc) {
            out_path = argv[++i];
        } else if (strcmp(argv[i], "-t") == 0 && i + 1 < argc) {
            template_path = argv[++i];
        } else if (strcmp(argv[i], "-i") == 0 && i + 1 < argc) {
            iterations = atoi(argv[++i]);
        } else if (strcmp(argv[i], "-s") == 0 && i + 1 < argc) {
            seed = (unsigned int)strtoul(argv[++i], NULL, 10);
        } else {
            printf("未知参数: %s\n", argv[i]);
            usage();
            return 1;
        }
    }

    t0 = now_sec();

    /* 1. 读数据 */
    read_notes(notes_path);
    printf("读取: %d 篇笔记, %d 条链接\n", note_count, edge_count);

    /* 2. 建邻接表、PageRank、星团 */
    build_adjacency();
    compute_pagerank();
    detect_clusters();
    name_clusters();

    t1 = now_sec();
    printf("星团: %d 个\n", cluster_count);
    print_top_notes();

    if (strcmp(cmd, "scan") == 0) {
        printf("扫描完成 (%.3f 秒)\n", t1 - t0);
        return 0;
    }

    /* 3. 3D 布局 */
    printf("布局: %d 轮 ...\n", iterations);
    layout_notes(iterations, seed);
    t2 = now_sec();
    printf("布局完成: %.3f 秒\n", t2 - t1);

    /* 4. 导出 */
    export_json();
    if (!inject_html(template_path, out_path)) {
        return 1;
    }
    t3 = now_sec();
    printf("输出: %s (%.1f KB)\n", out_path, (double)json_size() / 1024.0);
    printf("总耗时: %.3f 秒\n", t3 - t0);
    printf("双击 %s 即可查看星云。\n", out_path);

    return 0;
}
```

---

## `tests/test_core.c`

```c
/* tests/test_core.c -- 只测 C 基础部分，不依赖任何第三方库 */
#include <math.h>
#include <stdio.h>
#include <string.h>

#include "../src/nebula.h"

static int failures = 0;

#define CHECK(cond)                                                          \
    do {                                                                     \
        if (!(cond)) {                                                       \
            printf("  FAIL  %s:%d  %s\n", __FILE__, __LINE__, #cond);        \
            failures++;                                                      \
        }                                                                    \
    } while (0)

static void write_sample(void) {
    FILE *f = fopen("test_notes.txt", "w");
    if (f == NULL) {
        printf("cannot create test file\n");
        return;
    }
    fputs("MINDWEAVE 1\n"
          "TITLE test-vault\n"
          "NOTE 0\n"
          "A\n"
          "a.md\n"
          "x,y\n"
          "first note\n"
          "NOTE 1\n"
          "B\n"
          "b.md\n"
          "y\n"
          "second note\n"
          "NOTE 2\n"
          "C\n"
          "c.md\n"
          "z\n"
          "third note\n"
          "LINK 0 1\n"
          "LINK 1 2\n",
          f);
    fclose(f);
}

int main(void) {
    float rms = 0.0f;
    float x0;
    int i;

    printf("[read]\n");
    write_sample();
    CHECK(read_notes("test_notes.txt") == 3);
    CHECK(strcmp(graph_title, "test-vault") == 0);
    CHECK(note_count == 3);
    CHECK(edge_count == 2);
    CHECK(strcmp(notes[0].title, "A") == 0);
    CHECK(strcmp(notes[2].path, "c.md") == 0);

    printf("[adjacency + pagerank]\n");
    build_adjacency();
    CHECK(notes[0].degree == 1);
    CHECK(notes[1].degree == 2);
    CHECK(notes[2].degree == 1);
    compute_pagerank();
    for (i = 0; i < note_count; i++) {
        CHECK(notes[i].pr >= 0.0f && notes[i].pr <= 1.0f + 0.0001f);
    }

    printf("[clusters]\n");
    detect_clusters();
    name_clusters();
    CHECK(cluster_count == 1);
    CHECK(cluster_size[0] == 3);
    CHECK(notes[0].cluster == 0);
    CHECK(cluster_label[0][0] != '\0');

    printf("[layout]\n");
    layout_notes(150, 12345);
    for (i = 0; i < note_count; i++) {
        CHECK(isfinite(notes[i].x));
        CHECK(isfinite(notes[i].y));
        CHECK(isfinite(notes[i].z));
        rms += notes[i].x * notes[i].x + notes[i].y * notes[i].y +
               notes[i].z * notes[i].z;
    }
    rms = sqrtf(rms / (float)note_count);
    CHECK(fabsf(rms - 40.0f) < 1.0f);

    /* 同样的种子应该得到同样的结果 */
    x0 = notes[0].x;
    layout_notes(150, 12345);
    CHECK(notes[0].x == x0);

    remove("test_notes.txt");

    if (failures != 0) {
        printf("\n%d 项测试失败\n", failures);
        return 1;
    }
    printf("\n全部测试通过\n");
    return 0;
}
```
