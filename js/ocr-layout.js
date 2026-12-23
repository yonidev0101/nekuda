/* Turns Tesseract output into lines for Nekuda: right-to-left word order,
   lines split at wide gaps (columns, pictures), noise dropped, low-confidence
   words reported so the editor can flag them. Pixel units. */
(function (root) {
  const HEB = /[א-ת]/, NIK = /[֑-ֽֿ-ׇ]/g, JUNK = /[|\[\]{}<>_~^]/g;   // nikud and cantillation, but keep the maqaf (U+05BE)
  const clean = t => t.replace(NIK, '').replace(JUNK, '').trim();
  const bare = t => t.replace(/[^א-ת'"׳״]/g, '');
  function ocrToParas(data) {
    const paras = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) {
      const segs = [];
      for (const ln of p.lines || []) {
        const row = (ln.rowAttributes && ln.rowAttributes.rowHeight) || (ln.bbox.y1 - ln.bbox.y0);
        const base = ln.baseline ? (ln.baseline.y0 + ln.baseline.y1) / 2 : ln.bbox.y1;
        const words = (ln.words || []).map(w => ({ t: clean(w.text), c: w.confidence, b: w.bbox }))
          .filter(w => w.t)
          .sort((a, b) => b.b.x1 - a.b.x1);
        let cur = [];
        const flush = () => {
          let ws = cur.slice(); cur = [];
          // trim non-Hebrew tokens at both ends (noise, or numbering like "3" that stays as in the original)
          const noise = w => !HEB.test(w.t) || w.c < 25;
          while (ws.length && noise(ws[0])) ws.shift();
          while (ws.length && noise(ws[ws.length - 1])) ws.pop();
          const heb = ws.filter(w => HEB.test(w.t));
          if (!heb.length) return;
          const avg = heb.reduce((s, w) => s + w.c, 0) / heb.length;
          if (avg < 30 || !heb.some(w => w.c >= 35)) return;   // pictures, stains
          const tiny = heb.filter(w => bare(w.t).replace(/['"׳״]/g, '').length <= 1).length;
          if (heb.length >= 3 && tiny / heb.length > 0.4) return;   // scattered single letters = picture noise (short lines like "קטע ב'" stay)
          const x0 = Math.min(...ws.map(w => w.b.x0)), x1 = Math.max(...ws.map(w => w.b.x1));
          const y0 = Math.min(...ws.map(w => w.b.y0)), y1 = Math.max(...ws.map(w => w.b.y1));
          segs.push({ bbox: [x0, y0, x1, y1], base, row, text: ws.map(w => w.t).join(' '),
                      low: heb.filter(w => w.c < 75).map(w => bare(w.t)).filter(Boolean) });
        };
        for (const w of words) {
          if (cur.length && cur[cur.length - 1].b.x0 - w.b.x1 > 1.2 * row) flush();
          cur.push(w);
        }
        flush();
      }
      if (segs.length) paras.push(segs);
    }
    return paras;
  }
  /* Google Vision fullTextAnnotation.pages -> the Tesseract shape ocrToParas reads.
     Vision has no lines: they end at EOL/LINE_BREAK/HYPHEN breaks. Punctuation that
     Vision returns as its own word (no break before it) is glued to the previous word. */
  function visionToData(pages) {
    const box = bb => {
      const xs = bb.vertices.map(v => v.x || 0), ys = bb.vertices.map(v => v.y || 0);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    };
    const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
    const lineOf = words => ({ words, bbox: words.reduce((u, w) => union(u, w.bbox), words[0].bbox) });
    const blocks = [];
    for (const pg of pages || []) for (const b of pg.blocks || []) {
      if (b.blockType && b.blockType !== 'TEXT') continue;
      const paragraphs = [];
      for (const p of b.paragraphs || []) {
        const lines = [];
        let cur = [], glue = false;
        for (const w of p.words || []) {
          const syms = w.symbols || [];
          const text = syms.map(s => s.text).join('');
          const brk = (((syms[syms.length - 1] || {}).property || {}).detectedBreak || {}).type;
          const word = { text, confidence: 100 * (w.confidence == null ? 1 : w.confidence), bbox: box(w.boundingBox) };
          const prev = cur[cur.length - 1];
          if (glue && prev) { prev.text += text; prev.bbox = union(prev.bbox, word.bbox); prev.confidence = Math.min(prev.confidence, word.confidence); }
          else cur.push(word);
          glue = !brk;
          if (brk === 'EOL_SURE_SPACE' || brk === 'LINE_BREAK' || brk === 'HYPHEN') { if (cur.length) lines.push(lineOf(cur)); cur = []; glue = false; }
        }
        if (cur.length) lines.push(lineOf(cur));
        if (lines.length) paragraphs.push({ lines });
      }
      if (paragraphs.length) blocks.push({ paragraphs });
    }
    return { blocks };
  }
  root.ocrToParas = ocrToParas;
  root.visionToData = visionToData;
})(typeof self !== 'undefined' ? self : globalThis);
