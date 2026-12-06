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
