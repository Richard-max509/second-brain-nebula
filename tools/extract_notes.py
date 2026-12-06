#!/usr/bin/env python3
"""把 Markdown 笔记目录转换成 C 引擎能读的 notes.txt。

这一部分是 AI 辅助生成的“数据管道”，C 引擎只认简单的行格式：

    MINDWEAVE 1
    TITLE demo-vault
    NOTE 0
    标题
    相对路径.md
    标签1,标签2
    摘要
    ...
    LINK 0 1
    LINK 3 1

用法:
    python tools/extract_notes.py demo-vault -o build/notes.txt
"""

import argparse
import re
import sys
from pathlib import Path

# [[目标]] / [[目标|别名]] / [[目标#小节]]
LINK_RE = re.compile(r"\[\[([^\]]+)\]\]")
# 行内 #标签（排除标题 "# " 和 C# 这种）
TAG_RE = re.compile(r"(?<![\w#])#([\w\u4e00-\u9fff][\w\u4e00-\u9fff\-]*)")
FENCE_RE = re.compile(r"```.*?```|~~~.*?~~~", re.S)
HEADING_RE = re.compile(r"^#{1,6}\s+.*$", re.M)


def split_frontmatter(text: str):
    """返回 (frontmatter 里的 title, tags, 正文)"""
    title = None
    tags = []
    if text.startswith("---"):
        m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n", text, re.S)
        if m:
            fm = m.group(1)
            body = text[m.end():]
            in_tags = False
            for line in fm.splitlines():
                line = line.strip()
                low = line.lower()
                if low.startswith("title:"):
                    title = line.split(":", 1)[1].strip().strip("\"'")
                    in_tags = False
                elif low.startswith("tags:") or low.startswith("tag:"):
                    value = line.split(":", 1)[1].strip()
                    if value.startswith("[") and value.endswith("]"):
                        value = value[1:-1]
                    if value:
                        tags += [t.strip().strip("\"'") for t in value.split(",")]
                        in_tags = False
                    else:
                        in_tags = True
                elif in_tags and line.startswith("- "):
                    tags.append(line[2:].strip())
                else:
                    in_tags = False
            return title, tags, body
    return None, [], text


def extract_title(body: str, fallback: str) -> str:
    m = re.search(r"^#\s+(.+)$", body, re.M)
    if m:
        return m.group(1).strip().rstrip("#").strip()
    return fallback


def extract_tags(body: str):
    text = FENCE_RE.sub(" ", body)
    text = HEADING_RE.sub(" ", text)
    tags = []
    for m in TAG_RE.finditer(text):
        tag = m.group(1).strip().lower()
        if tag and tag not in tags:
            tags.append(tag)
    return tags


def extract_links(body: str):
    text = FENCE_RE.sub(" ", body)
    links = []
    for m in LINK_RE.finditer(text):
        target = m.group(1).split("|")[0].split("#")[0].split("^")[0].strip()
        target = target.replace("\\", "/").split("/")[-1]
        if target.lower().endswith(".md"):
            target = target[:-3]
        target = target.strip().lower()
        if not target or target.startswith("http"):
            continue
        if target not in links:
            links.append(target)
    return links


def make_excerpt(body: str) -> str:
    text = FENCE_RE.sub(" ", body)
    text = HEADING_RE.sub(" ", text)
    text = LINK_RE.sub(lambda m: m.group(1).split("|")[0].split("#")[0], text)
    text = re.sub(r"[*_`>#\-\[\]]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > 110:
        return text[:110] + "…"
    return text


def clean_field(s: str, limit_bytes: int) -> str:
    """一行一个字段，不能有换行/制表符；按 UTF-8 字节截断，避免撑爆 C 的数组"""
    s = s.replace("\r", " ").replace("\n", " ").replace("\t", " ")
    s = re.sub(r"\s+", " ", s).strip()
    data = s.encode("utf-8")
    if len(data) > limit_bytes:
        s = data[:limit_bytes].decode("utf-8", "ignore")
    return s


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("vault", help="Markdown 笔记目录")
    parser.add_argument("-o", "--out", default="build/notes.txt", help="输出文件")
    args = parser.parse_args()

    vault = Path(args.vault)
    if not vault.is_dir():
        sys.exit(f"目录不存在: {vault}")

    files = sorted(p for p in vault.rglob("*.md") if p.is_file())
    if not files:
        sys.exit(f"{vault} 下没有 .md 文件")

    # 第一遍：收集标题、路径、标签、摘要、原始链接
    records = []
    stem_to_id = {}
    duplicate_stems = 0

    for path in files:
        raw = path.read_text(encoding="utf-8", errors="replace")
        rel = path.relative_to(vault).as_posix()
        fm_title, fm_tags, body = split_frontmatter(raw)
        title = fm_title or extract_title(body, path.stem)
        tags = fm_tags + extract_tags(body)
        # 去重，保持顺序
        clean_tags = []
        for t in tags:
            t = t.strip().lower()
            if t and t not in clean_tags:
                clean_tags.append(t)

        stem = path.stem.lower()
        if stem in stem_to_id:
            duplicate_stems += 1
        else:
            stem_to_id[stem] = len(records)

        records.append({
            "title": clean_field(title, 120) or path.stem,
            "path": clean_field(rel, 240),
            "tags": clean_tags[:6],
            "excerpt": clean_field(make_excerpt(body), 500) or "（暂无摘要）",
            "links": extract_links(body),
        })

    # 第二遍：把链接解析成编号
    edges = []
    dangling = 0
    for i, rec in enumerate(records):
        for target in rec["links"]:
            j = stem_to_id.get(target)
            if j is None:
                dangling += 1
                continue
            if j == i:
                continue
            if (i, j) not in edges:
                edges.append((i, j))

    # 写出
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="\n") as f:
        f.write("MINDWEAVE 1\n")
        f.write(f"TITLE {clean_field(vault.name, 100)}\n")
        for i, rec in enumerate(records):
            f.write(f"NOTE {i}\n")
            f.write(rec["title"] + "\n")
            f.write(rec["path"] + "\n")
            f.write(clean_field(",".join(rec["tags"]), 180) + "\n")
            f.write(rec["excerpt"] + "\n")
        for a, b in edges:
            f.write(f"LINK {a} {b}\n")

    print(f"笔记 {len(records)} 篇, 链接 {len(edges)} 条, 未解析 {dangling} 条")
    if duplicate_stems:
        print(f"提示: {duplicate_stems} 个同名文件，双链只指向第一个")
    print(f"已写入 {out}")


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    main()
