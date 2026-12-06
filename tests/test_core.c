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
