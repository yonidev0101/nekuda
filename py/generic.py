"""Generic mode: vocalize any PDF design by replacing each text line in place.

Every line keeps its position (baseline), size, color, weight and alignment.
Lines are grouped by text block so Dicta gets the full sentence as context;
the vocalized words are split back onto the original lines.
"""
import re

import pymupdf

from extract import line_text

HEB = re.compile(r"[א-ת]")
CSS = """
@font-face {font-family: heebo; src: url(heebo-400.ttf);}
@font-face {font-family: heebo; font-weight: bold; src: url(heebo-700.ttf);}
html, body, p {margin: 0; padding: 0;}
p {direction: rtl; line-height: 1; white-space: nowrap;}
"""
ASCENT = 0.8  # MuPDF puts the baseline at 0.8 * font-size with line-height 1
_fonts = {}


def _font(bold, fonts_dir):
    key = (bold, fonts_dir)
    if key not in _fonts:
        name = "heebo-700.ttf" if bold else "heebo-400.ttf"
        _fonts[key] = pymupdf.Font(fontfile=f"{fonts_dir}/{name}")
    return _fonts[key]


def _span_info(line):
    sp = max(line["spans"], key=lambda s: len(s.get("chars") or s.get("text") or ""))
    font = sp["font"].lower()
    bold = bool(sp["flags"] & 16) or any(k in font for k in ("bold", "black", "heavy", "semibold"))
    return sp["size"], sp["color"], bold, sp["origin"][1]


def _segments(line, size):
    """Split a PDF line where a wide horizontal gap separates columns
    (e.g. a table row: description ... price)."""
    chars = [c for sp in line["spans"] for c in sp["chars"]]
    chars.sort(key=lambda c: -c["bbox"][0])
    gap = max(1.6 * size, 10)
    segs, cur = [], []
    for c in chars:
        if cur and cur[-1]["bbox"][0] - c["bbox"][2] > gap:
            segs.append(cur)
            cur = []
        cur.append(c)
    if cur:
        segs.append(cur)
    out = []
    for seg in segs:
        ink = [c for c in seg if c["c"].strip()]  # bbox from visible glyphs only
        if not ink:
            continue
        r = pymupdf.Rect(ink[0]["bbox"])
        for c in ink[1:]:
            r |= pymupdf.Rect(c["bbox"])
        out.append({"spans": [{"chars": seg}], "bbox": tuple(r)})
    return out


def find_generic_fields(doc):
    fields = []
    for page in doc:
        pw = page.rect.width
        nblock = 0
        first = len(fields)
        for b in page.get_text("rawdict")["blocks"]:
            if b["type"] != 0:
                continue
            lines, seen = [], set()
            for l in b["lines"]:
                if abs(l["dir"][1]) > 0.01:  # rotated text: leave untouched
                    continue
                size, color, bold, base = _span_info(l)
                for seg in _segments(l, size):
                    t = line_text(seg)
                    if not t or not HEB.search(t):
                        continue  # numbers / English only: keep the original
                    r = pymupdf.Rect(seg["bbox"])
                    key = (t, round(r.x0), round(r.y0))
                    if key in seen:  # "fake bold" duplicates
                        continue
                    seen.add(key)
                    lines.append(dict(rect=list(r), size=size, color=color, bold=bold,
                                      base=base, text=t, n=len(t.split())))
            if not lines:
                continue
            # reading order: rows top to bottom, right to left inside a row
            lines.sort(key=lambda x: (round(x["base"] / 3), -x["rect"][0]))
            bx0 = min(x["rect"][0] for x in lines)
            bx1 = max(x["rect"][2] for x in lines)
            for x in lines:
                x0, _, x1, _ = x["rect"]
                if len(lines) == 1:
                    mid = (x0 + x1) / 2
                    x["align"] = "center" if abs(mid - pw / 2) < 12 and x1 < pw - 40 else "right"
                elif abs(x1 - bx1) < 3:
                    x["align"] = "right"
                elif abs((x0 + x1) / 2 - (bx0 + bx1) / 2) < 3:
                    x["align"] = "center"
                elif abs(x0 - bx0) < 3:
                    x["align"] = "left"
                else:
                    x["align"] = "right"
            u = pymupdf.Rect(lines[0]["rect"])
            for x in lines[1:]:
                u |= pymupdf.Rect(x["rect"])
            nblock += 1
            fields.append(dict(
                card=f"{page.number}-g", kind="block", page=page.number,
                text=" ".join(x["text"] for x in lines), lines=lines,
                size=max(x["size"] for x in lines), rect=list(u),
                erase=[x["rect"] for x in lines]))
        _margins(fields[first:], pw)
    for i, f in enumerate(fields):
        f["id"] = i
    return fields


def _margins(fields, pw):
    """How far each line may grow with its nikud: up to the page's own text margins.
    A line that fills the whole width sits in the middle of the page too, but it is
    a line of a paragraph and not a centered one."""
    if not fields:
        return
    lines = [x for f in fields for x in f["lines"]]
    right = max(x["rect"][2] for x in lines)
    left = min(min(x["rect"][0] for x in lines), max(0, pw - right))
    for f in fields:
        for x in f["lines"]:
            x0, _, x1, _ = x["rect"]
            if len(f["lines"]) == 1 and x["align"] == "center" and abs(x1 - right) < 3 \
                    and any(o is not x and abs(o["rect"][2] - right) < 3 for o in lines):
                x["align"] = "right"
            mid = (x0 + x1) / 2
            x["room"] = (2 * min(mid - left, right - mid) if x["align"] == "center"
                         else right - x0 if x["align"] == "left" else x1 - left)


def _hex(c):
    return f"#{c:06x}"


def _put_line(page, line, text, scale, fonts_dir, archive):
    size = line["size"] * scale
    r = pymupdf.Rect(line["rect"])
    font = _font(line["bold"], fonts_dir)
    width = font.text_length(text, fontsize=size)
    room = max(r.width * 1.12, r.width + size)  # allow a little growth
    if line.get("room") is not None:  # and not past the page's margins
        room = min(room, max(r.width, line["room"]) + 0.3 * size)
    if width > room:  # shrink to fit instead of overflowing the design
        size *= room / width
        width = room
    pad = 2
    if line["align"] == "center":
        cx = (r.x0 + r.x1) / 2
        x0, x1, align = cx - width / 2 - pad, cx + width / 2 + pad, "center"
    elif line["align"] == "left":
        x0, x1, align = r.x0, r.x0 + width + pad, "right"  # MuPDF quirk: 'right' renders flush-left in rtl
    else:
        x0, x1, align = r.x1 - width - pad, r.x1, "start"  # 'start' = right in rtl
    top = line["base"] - ASCENT * size
    box = pymupdf.Rect(x0, top, x1, top + size * 1.4)  # room below the letters for nikud (sheva, kamatz)
    weight = "bold" if line["bold"] else "normal"
    html = (f'<p style="font-family:heebo;font-weight:{weight};font-size:{size:.2f}pt;'
            f'color:{_hex(line["color"])};text-align:{align}">{text}</p>')
    spare, _ = page.insert_htmlbox(box, html, css=CSS, archive=archive, scale_low=0.8)
    return spare >= 0


def _put_marks(page, groups):
    """Nikud drawn as vector shapes over the untouched picture."""
    sh = page.new_shape()
    for m in groups:
        col = tuple(v / 255 for v in m["color"])
        if m["halos"]:
            for x, y, r in m["halos"]:
                sh.draw_circle((x, y), r)
            sh.finish(color=None, fill=tuple(v / 255 for v in m["bg"]), width=0)
        if m["dots"]:
            for x, y, r in m["dots"]:
                sh.draw_circle((x, y), r)
            sh.finish(color=None, fill=col, width=0)
        for x0, y0, x1, y1, w in m["bars"]:
            sh.draw_line((x0, y0), (x1, y1))
            sh.finish(color=col, width=w, lineCap=1)
    sh.commit(overlay=True)


def _put_text(page, o, fonts_dir, archive):
    """Text added on the picture: each line hangs from its baseline, flush right at x."""
    size = o["size"]
    font = _font(o["bold"], fonts_dir)
    color = (o["color"][0] << 16) | (o["color"][1] << 8) | o["color"][2]
    for i, text in enumerate(o["lines"]):
        if not text.strip():
            continue
        base = o["y"] + i * size * 1.35
        width = font.text_length(text, fontsize=size) * 1.05 + size
        line = dict(size=size, rect=[o["x"] - width, base - size, o["x"], base + size * 0.4],
                    bold=o["bold"], align="right", base=base, color=color)
        _put_line(page, line, text.replace("&", "&amp;").replace("<", "&lt;"), 1.0, fonts_dir, archive)


def render_generic(doc, fields, scale, fonts_dir):
    archive = pymupdf.Archive(fonts_dir)
    by_page = {}
    for f in fields:
        by_page.setdefault(f["page"], []).append(f)
    for pno, fs in by_page.items():
        page = doc[pno]
        vector = [f for f in fs if not f.get("scanned")]
        for f in vector:
            for r in f["erase"]:
                r = pymupdf.Rect(r)
                ym = (r.y0 + r.y1) / 2
                page.add_redact_annot(pymupdf.Rect(r.x0, ym - 1.2, r.x1, ym + 1.2), fill=False)
        if vector:
            page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                                  graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
        for f in fs:  # covers go under everything else on the page
            for o in f.get("objs") or []:
                if o["type"] == "cover":
                    page.draw_rect(pymupdf.Rect(o["rect"]), color=None, fill=tuple(v / 255 for v in o["color"]), overlay=True)
        for f in fs:
            if f.get("scanned") and not f.get("marks"):  # text is part of an image: paint the paper colour over it
                for x in f["lines"]:
                    if not x.get("keep"):
                        page.draw_rect(pymupdf.Rect(x["erase"]), color=None, fill=x["bg"], overlay=True)
        for f in fs:
            if f.get("marks"):  # the picture stays as it is, only the nikud is added
                _put_marks(page, f["marks"])
                f["fits"] = True
                continue
            final = (f.get("final") or f["text"]).replace("&", "&amp;").replace("<", "&lt;")
            words = final.split()
            lines = f["lines"]
            ok = True
            if sum(x["n"] for x in lines) == len(words):
                i = 0
                for x in lines:
                    ok &= x.get("keep") or _put_line(page, x, " ".join(words[i:i + x["n"]]), scale, fonts_dir, archive)
                    i += x["n"]
            else:
                # word count changed by a free edit: spread words proportionally
                total = sum(x["n"] for x in lines) or 1
                i = 0
                for k, x in enumerate(lines):
                    n = len(words) - i if k == len(lines) - 1 else round(len(words) * x["n"] / total)
                    ok &= x.get("keep") or _put_line(page, x, " ".join(words[i:i + n]), scale, fonts_dir, archive)
                    i += n
            f["fits"] = ok
        for f in fs:  # new text goes over everything
            for o in f.get("objs") or []:
                if o["type"] == "text":
                    _put_text(page, o, fonts_dir, archive)


# ---------------------------------------------------------------- scanned pages (OCR)
def scanned_pages(doc):
    """Pages whose text lives only inside images (scans, photos)."""
    out = []
    for page in doc:
        has_heb = bool(HEB.search(page.get_text()))
        if not has_heb and page.get_images():
            out.append(page.number)
    return out


def _sample(pix, rect, scale, band=False):
    """Paper colour (bright ring around the line) and ink colour (darkest pixels inside).
    With band, light letters on an even dark or coloured band count as plain too: only
    removing nikud writes such a line again, adding nikud draws on the letters as they are."""
    x0, y0, x1, y1 = (int(rect.x0 * scale), int(rect.y0 * scale), int(rect.x1 * scale), int(rect.y1 * scale))
    W, H = pix.width, pix.height
    ring, ink = [], []
    step = max(1, (x1 - x0) // 120)
    for x in range(max(0, x0), min(W, x1), step):
        for y in (y0 - 2, y1 + 2):
            if 0 <= y < H:
                ring.append(pix.pixel(x, y)[:3])
        for y in range(max(0, y0), min(H, y1), 2):
            ink.append(pix.pixel(x, y)[:3])
    lum = lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
    plain, light = True, True
    if ring:
        ring.sort(key=lum)
        ls = [lum(c) for c in ring]
        lo, hi = ls[int(len(ls) * 0.2)], ls[int(len(ls) * 0.9)]
        light = ls[len(ls) // 2] > 150 or not band
        # the side of the ring away from neighbouring text: bright paper, or a dark or coloured band
        bg = ring[int(len(ring) * (0.7 if light else 0.3))]
        # a plain background is even; a picture behind the line is not
        plain = hi - lo < 60 and (band or lum(bg) > 150)
    else:
        bg = (255, 255, 255)
    ink.sort(key=lum)
    if not light:  # light letters on a dark or coloured band: the ink is the brightest part
        ink.reverse()
    pick = ink[: max(1, len(ink) // 25)]
    if pick and (light or lum(pick[len(pick) // 2]) - lum(bg) > 70):
        fg = tuple(sorted(c[i] for c in pick)[len(pick) // 2] for i in range(3))
    else:
        fg, plain = (20, 20, 20), plain and light  # no clear letters on a dark band: leave it
    return tuple(v / 255 for v in bg), (fg[0] << 16) | (fg[1] << 8) | fg[2], plain


def _reach(pix, rect, scale, bg):
    """The area to paint over when the nikud has to go too: past the letters, above and
    below, for as long as the row is still the line's own background. A row that is
    mostly another colour (a band, a frame, a picture) is where it stops."""
    W, H = pix.width, pix.height
    x0, x1 = max(0, int(rect.x0 * scale)), min(W, int(rect.x1 * scale))
    y0, y1 = int(rect.y0 * scale), int(rect.y1 * scale)
    h = max(1, y1 - y0)
    ref = tuple(int(v * 255) for v in bg)
    step = max(1, (x1 - x0) // 80)

    def own(y):
        px = [pix.pixel(x, y)[:3] for x in range(x0, x1, step)]
        same = sum(1 for c in px if sum(abs(c[i] - ref[i]) for i in range(3)) < 90)
        return bool(px) and same >= 0.5 * len(px)

    bot = y1
    while bot + 1 < min(H, y1 + int(0.55 * h)) and own(bot + 1):
        bot += 1
    top = y0
    while top - 1 > max(0, y0 - int(0.35 * h)) and own(top - 1):
        top -= 1
    return [rect.x0 - 3, min(top / scale, rect.y0 - 3), rect.x1 + 3, max(bot / scale, rect.y1 + 3)]


def prepare_scan(doc, pages, fonts_dir):
    """pages: [{page, dpi, paras: [[{bbox:[x0,y0,x1,y1], base, row, text, low:[...]}]]}]
    Builds generic-style fields from OCR lines (pixel units -> PDF points)."""
    font = _font(False, fonts_dir)
    fields = []
    for pg in pages:
        page = doc[pg["page"]]
        k = 72.0 / pg["dpi"]
        scale = min(2.0, 2400.0 / max(page.rect.width, page.rect.height))
        pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        pw = page.rect.width
        groups = []
        for para in pg["paras"]:
            lines = []
            for seg in para:
                x0, y0, x1, y1 = (v * k for v in seg["bbox"])
                r = pymupdf.Rect(x0, y0, x1, y1)
                text = seg["text"]
                natural = font.text_length(text, fontsize=1) or 1
                size_fit = r.width / natural
                size_row = seg["row"] * k * 0.95
                size = min(max(size_fit, size_row * 0.6), size_row * 1.5)
                bg, fg, plain = _sample(pix, r, scale, band=bool(pg.get("marks")))
                if not plain and seg.get("ov") is None:
                    continue  # never paint over a picture
                lines.append(dict(rect=list(r), size=size, color=fg, bold=False,
                                  base=seg["base"] * k, text=text, n=len(text.split()),
                                  bg=bg, low=seg.get("low", []), page=page.number, ov=seg.get("ov"), keep=not plain,
                                  erase=_reach(pix, r, scale, bg) if pg.get("marks") and plain
                                  else list(pymupdf.Rect(x0 - 3, y0 - 3, x1 + 3, y1 + 3))))
            # split a paragraph where the font size jumps or a large gap opens (title / body / credits)
            cur = []
            for x in lines:
                if cur:
                    prev = cur[-1]
                    jump = abs(x["size"] / prev["size"] - 1) > 0.28
                    gap = x["rect"][1] - prev["rect"][3] > 1.6 * prev["size"]
                    if jump or gap:
                        groups.append(cur)
                        cur = []
                cur.append(x)
            if cur:
                groups.append(cur)
        page_sizes = sorted(x["size"] for g in groups for x in g)
        body = page_sizes[len(page_sizes) // 2] if page_sizes else 0
        for lines in groups:
            sizes = sorted(x["size"] for x in lines)
            med = sizes[len(sizes) // 2]
            for x in lines:  # one size per paragraph, except clear outliers (titles)
                if 0.8 < x["size"] / med < 1.25:
                    x["size"] = med
            bx0 = min(x["rect"][0] for x in lines)
            bx1 = max(x["rect"][2] for x in lines)
            for x in lines:
                lx0, _, lx1, _ = x["rect"]
                mid = (lx0 + lx1) / 2
                if len(lines) == 1:
                    x["align"] = "center" if abs(mid - pw / 2) < 0.04 * pw and lx1 < pw * 0.9 else "right"
                elif abs(lx1 - bx1) < 6:
                    x["align"] = "right"
                elif abs(mid - (bx0 + bx1) / 2) < 6:
                    x["align"] = "center"
                else:
                    x["align"] = "right"
            for x in lines:
                x["bold"] = x["size"] > body * 1.3
            u = pymupdf.Rect(lines[0]["rect"])
            for x in lines[1:]:
                u |= pymupdf.Rect(x["rect"])
            low = sorted({w for x in lines for w in x.get("low", [])})
            fields.append(dict(card=f"{page.number}-g", kind="block", page=page.number, scanned=True,
                               text=" ".join(x["text"] for x in lines), lines=lines, low=low,
                               size=max(x["size"] for x in lines), rect=list(u), erase=[]))
    return fields
