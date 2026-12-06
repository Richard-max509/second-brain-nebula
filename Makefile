CC      := gcc
CFLAGS  ?= -std=c17 -O2 -Wall -Wextra -Isrc
LDFLAGS ?= -lm

ifeq ($(OS),Windows_NT)
EXE    := .exe
MKDIR  := powershell -NoProfile -Command "New-Item -ItemType Directory -Force build/obj | Out-Null"
CLEAN  := powershell -NoProfile -Command "Remove-Item -Recurse -Force build -ErrorAction SilentlyContinue"
CLEAN2 := powershell -NoProfile -Command "Remove-Item -Force dist/nebula.html -ErrorAction SilentlyContinue"
else
EXE    :=
MKDIR  := mkdir -p build/obj
CLEAN  := rm -rf build
CLEAN2 := rm -f dist/nebula.html
endif

BIN  := build/nebula$(EXE)
SRCS := $(wildcard src/*.c)
OBJS := $(patsubst src/%.c,build/obj/%.o,$(SRCS))
HDRS := $(wildcard src/*.h)

all: $(BIN)

$(BIN): $(OBJS)
	$(CC) $(OBJS) -o $@ $(LDFLAGS)

build/obj/%.o: src/%.c $(HDRS) | build/obj
	$(CC) $(CFLAGS) -c $< -o $@

build/obj:
	$(MKDIR)

demo: $(BIN)
	./$(BIN) build demo.notes.txt -o dist/nebula.html

extract:
	python tools/extract_notes.py demo-vault -o demo.notes.txt

test: build/test_core$(EXE)
	./build/test_core$(EXE)

build/test_core$(EXE): tests/test_core.c src/read.c src/graph.c src/layout.c src/util.c $(HDRS) | build/obj
	$(CC) $(CFLAGS) tests/test_core.c src/read.c src/graph.c src/layout.c src/util.c -o $@ $(LDFLAGS)

clean:
	-$(CLEAN)
	-$(CLEAN2)

.PHONY: all demo extract test clean
