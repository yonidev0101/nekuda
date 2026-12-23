"""Nekuda browser core (runs in Pyodide): find text fields, rebuild the PDF with nikud."""
import json
import re

import pymupdf

from extract import BOILER, line_text, strip_marks
import generic

FONTS = "/fonts"
CSS = """
@font-face {font-family: heebo; src: url(heebo-400.ttf);}
@font-face {font-family: heebo; font-weight: bold; src: url(heebo-700.ttf);}
@font-face {font-family: alef; src: url(alef-400.ttf);}
* {margin: 0; padding: 0;}
p {direction: rtl; line-height: 1.32;}
"""


# ---------------------------------------------------------------- PDF layout
def rows_by_side(page):
    mid = page.rect.width / 2
    frags = {"right": [], "left": []}
    for b in page.get_text("rawdict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            t = line_text(l)
            if not t or "___" in t or t in BOILER:
                continue
            r = pymupdf.Rect(l["bbox"])
            side = "right" if r.x0 > mid - 20 else "left"
            frags[side].append(((r.y0 + r.y1) / 2, r, l["spans"][0]["size"], t))
    out = {}
    for side, fs in frags.items():
        fs.sort(key=lambda f: f[0])
        rows, cur = [], []
        for f in fs:
            if cur and abs(f[0] - cur[0][0]) > 4:
                rows.append(cur)
                cur = []
            cur.append(f)
        if cur:
            rows.append(cur)
        merged = []
        for row in rows:
            row.sort(key=lambda f: -f[1].x0)
            rect = pymupdf.Rect(row[0][1])
            words, seen = [], set()
            for f in row:
                rect |= f[1]
                if f[3] not in seen:
                    seen.add(f[3])
                    words.append(f[3])
            merged.append({"rect": rect, "size": max(f[2] for f in row),
                           "text": " ".join(words)})
        out[side] = merged
    return out


def _union(rows):
    r = pymupdf.Rect(rows[0]["rect"])
    for x in rows[1:]:
        r |= x["rect"]
    return r


def find_fields(doc):
    """List of text fields to vocalize, in reading order."""
    fields = []
    for page in doc:
        for side, rows in rows_by_side(page).items():
            head = [r for r in rows if r["rect"].y0 < 112]
            if not head:
                continue
            title = max(head, key=lambda r: r["size"])
            body = [r for r in rows
                    if title["rect"].y0 < r["rect"].y0 < 305 and r not in head]
            qs = []
            for lo, hi in ((305, 370), (370, 450), (450, 545)):
                slot = [r for r in rows if lo <= r["rect"].y0 < hi]
                if slot:
                    qs.append(slot)
            if not body or not qs or title["text"].startswith("©"):
                continue
            card = f"{page.number}-{side}"
            q1_top = qs[0][0]["rect"].y0
            b = _union(body)
            fields.append(dict(card=card, kind="title", page=page.number,
                               text=title["text"], size=title["size"],
                               rect=list(title["rect"]), erase=[list(title["rect"])]))
            fields.append(dict(card=card, kind="body", page=page.number,
                               text=" ".join(r["text"] for r in body),
                               size=max(r["size"] for r in body),
                               rect=[b.x0, b.y0, b.x1, q1_top - 6],
                               erase=[list(r["rect"]) for r in body]))
            for slot in qs:
                u = _union(slot)
                fields.append(dict(card=card, kind="q", page=page.number,
                                   text=" ".join(r["text"] for r in slot),
                                   size=max(r["size"] for r in slot),
                                   rect=list(u), erase=[list(r["rect"]) for r in slot]))
    for i, f in enumerate(fields):
        f["id"] = i
    return fields


def _put(page, rect, text, family, size, align, bold, archive):
    weight = "bold" if bold else "normal"
    html = (f'<p style="font-family:{family};font-weight:{weight};'
            f'font-size:{size:.1f}pt;text-align:{align}">{text}</p>')
    spare, _ = page.insert_htmlbox(rect, html, css=CSS, archive=archive, scale_low=0.55)
    return spare >= 0


def render(pdf_bytes, fields, opts):
    """fields: find_fields() output, each with 'final' text. Returns PDF bytes."""
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    archive = pymupdf.Archive(str(FONTS))
    scale = float(opts.get("font_scale", 1.0))
    kinds = {k for k in ("title", "body", "q") if opts.get(k, True)}
    todo = [f for f in fields if f["kind"] in kinds]

    by_page = {}
    for f in todo:
        by_page.setdefault(f["page"], []).append(f)
    for pno, fs in by_page.items():
        page = doc[pno]
        for f in fs:
            for r in f["erase"]:
                r = pymupdf.Rect(r)
                ym = (r.y0 + r.y1) / 2
                page.add_redact_annot(pymupdf.Rect(r.x0, ym - 1.5, r.x1, ym + 1.5), fill=False)
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                              graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
        for f in fs:
            r = pymupdf.Rect(f["rect"])
            text = (f.get("final") or f["text"]).replace("&", "&amp;").replace("<", "&lt;")
            size = f["size"] * scale
            if f["kind"] == "title":
                box = pymupdf.Rect(r.x0 - 25, r.y0 - 9, r.x1 + 25, r.y1 + 4)
                ok = _put(page, box, text, "heebo", size, "center", True, archive)
            elif f["kind"] == "body":
                box = pymupdf.Rect(r.x0 - 2, r.y0 - 3, r.x1 + 2, r.y1)
                ok = _put(page, box, text, "heebo", size, "justify", False, archive)
            else:
                left = 40 if r.x0 < page.rect.width / 2 else 455
                box = pymupdf.Rect(left, r.y0 - 7, r.x1 + 2, r.y1 + 5)
                ok = _put(page, box, text, "alef", size, "start", False, archive)
            f["fits"] = ok
    return doc.tobytes(garbage=4, deflate=True)  # 4: each line brings its own copy of the font, keep one


MAX_PX = 4200  # longest side of any render; keeps memory far below the browser limit


def page_png(pdf_bytes, pno, dpi=80):
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    page = doc[pno]
    zoom = dpi / 72.0
    longest = max(page.rect.width, page.rect.height) * zoom
    if longest > MAX_PX:
        zoom *= MAX_PX / longest
    return page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("png")


# ---------------------------------------------------------------- remove nikud
def plain_text(doc):
    """The text of every page without nikud, line by line in reading order,
    a blank line between text blocks. Pages that are only images are listed
    in 'scanned' (the browser reads them with OCR)."""
    pages = []
    for page in doc:
        blocks = []
        for b in page.get_text("rawdict")["blocks"]:
            if b["type"] != 0:
                continue
            segs, seen = [], set()
            for l in b["lines"]:
                if abs(l["dir"][1]) > 0.01:
                    continue
                size, _, _, base = generic._span_info(l)
                for seg in generic._segments(l, size):
                    t = line_text(seg, strip=True)
                    r = seg["bbox"]
                    key = (t, round(r[0]), round(r[1]))
                    if not t or key in seen:  # "fake bold" duplicates
                        continue
                    seen.add(key)
                    segs.append((round(base / 3), -r[2], r[0], size, t))
            if not segs:
                continue
            segs.sort()
            rows, last, left = [], None, 0
            for row, neg_x1, x0, size, t in segs:
                if row == last:
                    # same row: glue touching pieces (a number and its comma),
                    # a wide gap is a column, a table cell
                    gap = left - (-neg_x1)
                    rows[-1] += ("" if gap < 0.15 * size else " " if gap < 1.6 * size else "   ") + t
                else:
                    rows.append(t)
                last, left = row, x0
            blocks.append("\n".join(rows))
        pages.append("\n\n".join(blocks))
    return {"pages": pages, "scanned": generic.scanned_pages(doc),
            "sizes": [[p.rect.width, p.rect.height] for p in doc]}


def docx_text(data):
    """The paragraphs of a Word file, without nikud."""
    import io
    import zipfile
    from html import unescape
    xml = zipfile.ZipFile(io.BytesIO(data)).read("word/document.xml").decode("utf-8")
    xml = re.sub(r"<w:tab/>", "<w:t>\t</w:t>", xml)
    xml = re.sub(r"<w:(?:br|cr)\b[^>]*/>", "<w:t>\n</w:t>", xml)
    paras = []
    for p in re.findall(r"<w:p\b[^>]*?(?:/>|>.*?</w:p>)", xml, re.S):
        paras.append("".join(unescape(t) for t in re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", p)))
    return strip_marks("\n".join(paras)).strip()


# ---------------------------------------------------------------- Word
_DOCX_PART = re.compile(r"word/(document|header\d*|footer\d*)\.xml$")
_DOCX_TOK = re.compile(r"<w:p(?=[\s>/])[^>]*?(/?)>|</w:p>|<w:t(?:\s[^>]*)?>([^<]*)</w:t>|<w:(?:tab|br|cr)\b[^>]*/>", re.S)


def _docx_paras(xml):
    """Paragraphs of one Word part, each with its text runs. Text boxes nest
    paragraphs inside paragraphs, so a run belongs to the innermost one."""
    from html import unescape
    stack, paras = [], []
    for m in _DOCX_TOK.finditer(xml):
        s = m.group(0)
        if s == "</w:p>":
            if stack:
                stack.pop()
        elif m.group(2) is not None:
            if stack:
                p = stack[-1]
                p["nodes"].append({"span": m.span(2), "text": strip_marks(unescape(m.group(2))),
                                   "gap": p["gap"] and bool(p["nodes"])})
                p["gap"] = False
        elif s.startswith("<w:p"):
            if m.group(1) != "/":
                p = {"nodes": [], "gap": False}
                stack.append(p)
                paras.append(p)
        elif stack:
            stack[-1]["gap"] = True
    for p in paras:
        p["text"] = "".join((" " if n["gap"] else "") + n["text"] for n in p["nodes"])
    return paras


def docx_fields(data):
    import io
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(data))
    parts = sorted((n for n in z.namelist() if _DOCX_PART.match(n)), key=lambda n: n != "word/document.xml")
    fields = []
    for part in parts:
        for k, p in enumerate(_docx_paras(z.read(part).decode("utf-8"))):
            if re.search("[\u05d0-\u05ea]", p["text"]):
                fields.append({"part": part, "k": k, "text": p["text"]})
    return fields


def _is_mark(ch):
    return 0x0591 <= ord(ch) <= 0x05C7 and ch not in "\u05be\u05c0\u05c3\u05c6"


def _spread(para, final):
    """The vocalized paragraph, cut back into the original runs so bold, size and
    color stay where they were. If the letters changed, it all goes in the first run."""
    cs = []
    for ch in final:
        if _is_mark(ch) and cs:
            cs[-1] += ch
        else:
            cs.append(ch)
    norm = lambda s: s.replace("\u05f3", "'").replace("\u05f4", '"')
    if norm("".join(c[0] for c in cs)) != norm(para["text"]):
        return [final] + [""] * (len(para["nodes"]) - 1)
    out, i = [], 0
    for n in para["nodes"]:
        i += 1 if n["gap"] else 0
        out.append("".join(cs[i:i + len(n["text"])]))
        i += len(n["text"])
    return out


def docx_render(data, fields):
    import io
    import zipfile
    from xml.sax.saxutils import escape
    by_part = {}
    for f in fields:
        by_part.setdefault(f["part"], {})[f["k"]] = f["final"]
    src = zipfile.ZipFile(io.BytesIO(data))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as out:
        for item in src.infolist():
            raw = src.read(item.filename)
            if item.filename in by_part:
                xml = raw.decode("utf-8")
                paras = _docx_paras(xml)
                edits = []
                for k, final in by_part[item.filename].items():
                    if k < len(paras) and paras[k]["nodes"]:
                        for n, t in zip(paras[k]["nodes"], _spread(paras[k], final)):
                            edits.append((n["span"], escape(t)))
                for (a, b), t in sorted(edits, reverse=True):
                    xml = xml[:a] + t + xml[b:]
                raw = xml.encode("utf-8")
            out.writestr(item, raw)
    return buf.getvalue()


def text_docx(text):
    """A plain right-to-left Word file from text, one paragraph per line."""
    import io
    import zipfile
    from xml.sax.saxutils import escape
    rpr = '<w:rPr><w:rFonts w:ascii="David" w:hAnsi="David" w:cs="David"/><w:sz w:val="28"/><w:szCs w:val="28"/><w:rtl/></w:rPr>'
    body = "".join('<w:p><w:pPr><w:bidi/></w:pPr><w:r>%s<w:t xml:space="preserve">%s</w:t></w:r></w:p>' % (rpr, escape(t))
                   for t in text.split("\n"))
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
           '<w:body>%s<w:sectPr/></w:body></w:document>' % body)
    types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
             '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", types)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/document.xml", doc)
    return buf.getvalue()


# ---------------------------------------------------------------- JS bridge
from pyodide.ffi import to_js


def _b(x):
    """Uint8Array (JsProxy) -> bytes."""
    return x.to_bytes() if hasattr(x, "to_bytes") else bytes(x)


SIGNATURE = "קראו את קטע המידע וענו על השאלות"


def _looks_like_worksheet(doc):
    """True only for the 'קוראים ויודעים' layout: its instruction line appears
    on most pages that have text."""
    text_pages = hits = 0
    for page in doc:
        lines = [line_text(l) for b in page.get_text("rawdict")["blocks"]
                 if b["type"] == 0 for l in b["lines"]]
        if not any(lines):
            continue
        text_pages += 1
        hits += any(t == SIGNATURE for t in lines)
    return text_pages > 0 and hits >= 0.6 * text_pages


def js_analyze(pdf_bytes, mode="auto"):
    """mode: auto | worksheet | generic. Auto picks the worksheet layout only
    when it is recognised on most pages, otherwise vocalizes in place.
    Pages that are pure images are reported in 'scanned' for OCR."""
    doc = pymupdf.open(stream=_b(pdf_bytes), filetype="pdf")
    fields = []
    if mode == "worksheet" or (mode == "auto" and _looks_like_worksheet(doc)):
        fields = find_fields(doc)
    if not fields:
        mode = "generic"
        fields = generic.find_generic_fields(doc)
    else:
        mode = "worksheet"
    return json.dumps({"pages": len(doc), "fields": fields, "mode": mode,
                       "scanned": generic.scanned_pages(doc),
                       "sizes": [[p.rect.width, p.rect.height] for p in doc]})


def js_image_to_pdf(img_bytes, ext):
    """A photo (jpg/png/webp...) becomes a one-page PDF with a normal page size
    (long side = A4, 842pt). Phone photos are tagged 72 DPI, so converting them
    as-is gives pages of thousands of points that are impossible to render."""
    data = _b(img_bytes)
    img = pymupdf.open(stream=data, filetype=str(ext))
    w, h = img[0].rect.width, img[0].rect.height
    k = 842.0 / max(w, h)
    out = pymupdf.open()
    page = out.new_page(width=w * k, height=h * k)
    page.insert_image(page.rect, stream=data)
    return to_js(memoryview(out.tobytes(garbage=3, deflate=True)))


def js_merge_pdfs(pdfs):
    """Several PDFs (each photo is already one) become one document, in order."""
    out = pymupdf.open()
    for b in pdfs:
        out.insert_pdf(pymupdf.open(stream=_b(b), filetype="pdf"))
    return to_js(memoryview(out.tobytes(garbage=3, deflate=True)))


def js_prepare_scan(pdf_bytes, pages_json):
    doc = pymupdf.open(stream=_b(pdf_bytes), filetype="pdf")
    return json.dumps(generic.prepare_scan(doc, json.loads(pages_json), FONTS))


def js_render(pdf_bytes, fields_json, opts_json):
    fields = json.loads(fields_json)
    opts = json.loads(opts_json)
    if opts.get("mode") == "generic":
        doc = pymupdf.open(stream=_b(pdf_bytes), filetype="pdf")
        generic.render_generic(doc, fields, float(opts.get("font_scale", 1.0)), FONTS)
        out = doc.tobytes(garbage=4, deflate=True)
    else:
        out = render(_b(pdf_bytes), fields, opts)
    overflow = [f["id"] for f in fields if f.get("fits") is False]
    return to_js([to_js(memoryview(out)), json.dumps(overflow)])


def js_page_png(pdf_bytes, pno, dpi):
    return to_js(memoryview(page_png(_b(pdf_bytes), int(pno), float(dpi))))


def js_plain_text(pdf_bytes):
    doc = pymupdf.open(stream=_b(pdf_bytes), filetype="pdf")
    return json.dumps(plain_text(doc))


def js_docx_fields(docx_bytes):
    return json.dumps(docx_fields(_b(docx_bytes)))


def js_docx_render(docx_bytes, fields_json):
    return to_js(memoryview(docx_render(_b(docx_bytes), json.loads(fields_json))))


def js_text_docx(text):
    return to_js(memoryview(text_docx(str(text))))


def js_docx_text(docx_bytes):
    return docx_text(_b(docx_bytes))
