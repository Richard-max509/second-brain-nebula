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
