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
