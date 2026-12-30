"""数文章里的逗号和分句：python3 -I count.py <稿件.md> [...]。只是线索，不是分数。"""
import re, sys


def prose(text):
    text = re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S)
    text = re.sub(r"```.*?```", "", text, flags=re.S)
    lines = [l for l in text.split("\n") if l.strip() and l[0] not in "|#!"]
    text = re.sub(r"\]\([^)]*\)", "", "\n".join(lines)).replace("[", "")
    return re.sub(r"(?<=\d),(?=\d)", "", text)


def pieces(marks, text):
    return [p.strip() for p in re.split(marks, text) if p.strip()]


for path in sys.argv[1:]:
    text = prose(open(path, encoding="utf-8").read())
    han = len(re.findall(r"[\u4e00-\u9fff]", text))
    print(path)
    if han > len(text) / 4:
        parts, sentences = pieces(r"[，。？！；：、\n]", text), pieces(r"[。？！\n]", text)
        print(f"  每 100 字逗号 {100 * text.count('，') / han:.1f}（他的短文 3.8）")
        print(f"  两个标点之间平均 {sum(map(len, parts)) / len(parts):.1f} 个字（他的短文 13.4）")
        short, long, unit = 15, 80, len
    else:
        words = len(text.split())
        sentences = pieces(r"[.?!](?=\s|$)|\n", text)
        print(f"  commas per 100 words {100 * text.count(',') / words:.1f} (the approved post: 2.0)")
        short, long, unit = 6, 40, lambda s: len(s.split())
    for a, b, c in zip(sentences, sentences[1:], sentences[2:]):
        if max(map(unit, (a, b, c))) <= short:
            print(f"  连着三个短句 / three short ones: {a} | {b} | {c}")
    for s in sentences:
        if unit(s) > long:
            print(f"  太长 / long: {s}")
