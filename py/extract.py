"""Extract reading-comprehension cards from a 'קוראים ויודעים' style PDF.

Fixes the RTL problems of these PDFs (numbers and punctuation in the wrong
place, duplicated "fake bold" text) by rebuilding every line from character
positions, right to left.
Output: JSON list of cards {page, title, text, questions}.
"""
import json
import re
import sys
import unicodedata

import pymupdf

BOILER = {"קוראים ויודעים", "קראו את קטע המידע וענו על השאלות",
          "הילה מרקס", "משחקים, נהנים, לומדים"}
NUM_RUN = re.compile(r"\d[\d.,:]*\d|\d")


# nikud and cantillation marks; the maqaf (05BE), paseq (05C0), sof pasuq (05C3)
# and nun hafukha (05C6) stay, they read as punctuation
MARKS = re.compile("[֑-ׇֽֿׁׂׅׄ]")


def strip_marks(t):
    # presentation forms such as U+FB31 (bet with dagesh) -> the plain letter
    t = re.sub("[יִ-ﭏ]", lambda m: unicodedata.normalize("NFKD", m.group(0)), t)
    return MARKS.sub("", t)


def line_text(line, strip=False):
    chars = [c for s in line["spans"] for c in s["chars"]]
    if strip:
        # drop the marks before sorting: their glyph positions would scatter them
        chars = [dict(c, c=strip_marks(c["c"])) for c in chars]
        chars = [c for c in chars if c["c"]]
    # dedupe overlapping duplicate glyphs (fake bold)
    seen, uniq = set(), []
    for c in chars:
        key = (c["c"], round(c["bbox"][0]))
        if key not in seen:
            seen.add(key)
            uniq.append(c)
    uniq.sort(key=lambda c: -c["bbox"][0])  # right-to-left visual order
    txt = "".join(c["c"] for c in uniq)
    # digit runs come out reversed: flip them back
    txt = NUM_RUN.sub(lambda m: m.group(0)[::-1], txt)
    # latin runs (e.g. NBA) also reversed
    txt = re.sub(r"[A-Za-z]{2,}", lambda m: m.group(0)[::-1], txt)
    # mirrored brackets
    txt = txt.translate(str.maketrans("()[]", ")(]["))
    return re.sub(r"\s+", " ", txt).strip()


def cards_from_page(page, pno):
    mid = page.rect.width / 2
    halves = {"right": [], "left": []}
    frags = {"right": [], "left": []}
    for b in page.get_text("rawdict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            t = line_text(l)
            if not t or "___" in t or t in BOILER:
                continue
            x0, y0, x1, y1 = l["bbox"]
            side = "right" if x0 > mid - 20 else "left"
            frags[side].append(((y0 + y1) / 2, y0, x0, l["spans"][0]["size"], t))
    # justified text sometimes splits one visual row into word fragments:
    # regroup fragments by row, then order right-to-left
    for side, fs in frags.items():
        fs.sort()
        rows, cur = [], []
        for f in fs:
            if cur and abs(f[0] - cur[0][0]) > 4:
                rows.append(cur)
                cur = []
            cur.append(f)
        if cur:
            rows.append(cur)
        for row in rows:
            row.sort(key=lambda f: -f[2])
            seen, words = set(), []
            for f in row:
                if f[4] not in seen:
                    seen.add(f[4])
                    words.append(f[4])
            halves[side].append((min(f[1] for f in row), max(f[3] for f in row), " ".join(words)))
    cards = []
    for side in ("right", "left"):  # right card is read first
        lines = sorted(set(halves[side]))
        if not lines:
            continue
        head = [r for r in lines if r[0] < 112]
        if not head:
            continue
        title = max(head, key=lambda r: r[1])
        # layout: body above y≈305, then three answer boxes
        body = [r for r in lines if title[0] < r[0] < 305 and r not in head]
        slots = [(305, 370), (370, 450), (450, 545)]
        qs = []
        for lo, hi in slots:
            q = " ".join(r[2] for r in lines if lo <= r[0] < hi)
            if q:
                qs.append(q)
        if not body or not qs or title[2].startswith("©"):
            continue  # cover / credits page
        cards.append({
            "page": pno + 1,
            "title": title[2],
            "text": " ".join(r[2] for r in body),
            "questions": qs,
        })
    return cards


def main(pdf, out):
    doc = pymupdf.open(pdf)
    cards = []
    for i, page in enumerate(doc):
        cards += cards_from_page(page, i)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(cards, f, ensure_ascii=False, indent=1)
    print(f"{len(cards)} cards -> {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
