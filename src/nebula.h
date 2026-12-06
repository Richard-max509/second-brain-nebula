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
