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
