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
