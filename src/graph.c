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
