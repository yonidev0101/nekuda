/* Nikud on top of a picture: nothing is erased, only the marks are added.
   measure() runs once, while the page's pixels are at hand: it finds each letter and
   stores where its marks can go, in PDF points, so it saves with the document.
   marks() needs no pixels: it turns the current nikud into dots and bars. */
(function (root) {
  const HEB = /[א-ת]/;
  const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  const bbox = v => { const xs = v.vertices.map(p => p.x || 0), ys = v.vertices.map(p => p.y || 0); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  function measure(canvas, visionPages, paras, k) {
    const W = canvas.width, H = canvas.height;
    const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const at = (x, y) => { const i = (y * W + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const words = [];
    for (const pg of visionPages || []) for (const b of pg.blocks || []) for (const p of b.paragraphs || []) for (const w of p.words || []) {
      const syms = (w.symbols || []).filter(s => HEB.test(s.text));
      if (syms.length) words.push({ syms, box: bbox(w.boundingBox) });
    }
    const out = {};
    paras.flat().forEach((seg, id) => {
      seg.ov = id;
      const [sx0, sy0, sx1, sy1] = seg.bbox;
      const mine = words.filter(w => { const cx = (w.box[0] + w.box[2]) / 2, cy = (w.box[1] + w.box[3]) / 2; return cx >= sx0 - 2 && cx <= sx1 + 2 && cy >= sy0 - 2 && cy <= sy1 + 2; })
        .sort((a, b) => b.box[2] - a.box[2]);
      if (mine.length) { const g = line(mine, W, H, at, k); if (g) out[id] = g; }
    });
    return out;
  }

  function line(ws, W, H, at, k) {
    const X0 = Math.min(...ws.map(w => w.box[0])), X1 = Math.max(...ws.map(w => w.box[2]));
    const Y0 = Math.min(...ws.map(w => w.box[1])), Y1 = Math.max(...ws.map(w => w.box[3]));
    if (X1 <= X0 || Y1 <= Y0) return null;
    /* how many separate blobs of color a (against color b) the line has */
    const pieces = (a, b) => {
      /* a little beyond the box, so the paper joins up around letters that touch its edge */
      const e = Math.max(4, (Y1 - Y0) >> 3), x0 = Math.max(0, X0 - e), y0 = Math.max(0, Y0 - e), w = Math.min(W, X1 + e) - x0, h = Math.min(H, Y1 + e) - y0, seen = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = at(x0 + x, y0 + y); seen[y * w + x] = dist(c, a) < dist(c, b) ? 1 : 0; }
      let n = 0;
      for (let i = 0; i < seen.length; i++) {
        if (seen[i] !== 1) continue;
        let size = 0; const st = [i]; seen[i] = 2;
        while (st.length) {
          const p = st.pop(), x = p % w; size++;
          for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < seen.length && seen[q] === 1) { seen[q] = 2; st.push(q); }
        }
        if (size >= 12) n++;
      }
      return n;
    };
    /* paper and ink, measured around and inside this line: white on green works like black on white */
    /* the most common color inside the words is the paper, unless the type is so heavy that it covers more.
       Letters are many separate blobs and paper is one sheet, so the color in more pieces is the ink */
    const hist = new Map();
    for (const w of ws) for (let y = Math.max(0, w.box[1]); y < Math.min(H, w.box[3]); y += 2) for (let x = Math.max(0, w.box[0]); x < Math.min(W, w.box[2]); x += 2) {
      const c = at(x, y), key = (c[0] >> 4) << 8 | (c[1] >> 4) << 4 | c[2] >> 4, e = hist.get(key);
      if (e) { e.n++; e.s[0] += c[0]; e.s[1] += c[1]; e.s[2] += c[2]; } else hist.set(key, { n: 1, s: [...c] });
    }
    if (!hist.size) return null;
    const avg = e => e.s.map(v => Math.round(v / e.n));
    const bins = [...hist.values()].sort((a, b) => b.n - a.n), first = avg(bins[0]);
    /* the farthest color that is really there: the blur between ink and paper is not a rival */
    const rival = bins.filter(e => e.n >= bins[0].n * .1).map(avg).sort((a, b) => dist(b, first) - dist(a, first))[0];
    const bg = rival && dist(rival, first) > 60 && pieces(rival, first) * 2 < pieces(first, rival) ? rival : first;
    const samples = [];
    for (let y = Math.max(0, Y0); y < Math.min(H, Y1); y += 2) for (let x = Math.max(0, X0); x < Math.min(W, X1); x += 2) { const c = at(x, y); samples.push([dist(c, bg), c]); }
    samples.sort((a, b) => b[0] - a[0]);
    const top = samples.slice(0, Math.max(20, samples.length >> 5));
    const ink = [0, 1, 2].map(c => med(top.map(s => s[1][c])));
    const cut = dist(ink, bg) * 0.42;
    const inks = ws.map(w => {
      const s = [];
      for (let y = Math.max(0, w.box[1]); y < Math.min(H, w.box[3]); y += 2) for (let x = Math.max(0, w.box[0]); x < Math.min(W, w.box[2]); x += 2) { const c = at(x, y); s.push([dist(c, bg), c]); }
      s.sort((a, b) => b[0] - a[0]);
      const t = s.slice(0, Math.max(8, s.length >> 4));
      return t.length ? [0, 1, 2].map(c => med(t.map(p => p[1][c]))) : ink;
    });
    if (cut < 25) return null;   // too little contrast to measure

    /* one ink mask for the area, with a summed table so "is this spot empty" costs nothing */
    const pad = Y1 - Y0, rx = Math.max(0, X0 - pad), ry = Math.max(0, Y0 - pad), rw = Math.min(W, X1 + pad) - rx, rh = Math.min(H, Y1 + pad) - ry;
    const mask = new Uint8Array(rw * rh), sat = new Int32Array((rw + 1) * (rh + 1));
    for (let y = 0; y < rh; y++) { let row = 0; for (let x = 0; x < rw; x++) {
      const v = dist(at(rx + x, ry + y), bg) > cut ? 1 : 0; mask[y * rw + x] = v; row += v;
      sat[(y + 1) * (rw + 1) + x + 1] = sat[y * (rw + 1) + x + 1] + row;
    } }
    const isInk = (x, y) => { const i = x - rx, j = y - ry; return i >= 0 && j >= 0 && i < rw && j < rh && mask[j * rw + i] === 1; };
    const inkIn = (x0, y0, x1, y1) => {
      const a = Math.max(0, x0 - rx), b = Math.max(0, y0 - ry), c = Math.min(rw, x1 - rx + 1), d = Math.min(rh, y1 - ry + 1);
      if (c <= a || d <= b) return 0;
      return sat[d * (rw + 1) + c] - sat[b * (rw + 1) + c] - sat[d * (rw + 1) + a] + sat[b * (rw + 1) + a];
    };

    /* a box can be taller than the band the text sits in: the line ends where its paper ends */
    const paperAt = y => { let n = 0, all = 0; for (let x = Math.max(0, X0); x < Math.min(W, X1); x += 3) { all++; if (dist(at(x, y), bg) <= cut) n++; } return n / (all || 1); };
    const midY = (Y0 + Y1) >> 1;
    let ceil = midY, floor = midY;
    while (ceil > Math.max(0, Y0 - 8) && paperAt(ceil - 1) >= .12) ceil--;
    while (floor < Math.min(H - 1, Y1 + 8) && paperAt(floor + 1) >= .12) floor++;

    /* Vision says roughly where each letter is, the pixels say exactly where */
    const letters = [];
    ws.forEach((w, wi) => { for (const s of w.syms) {
      const [a, t, b, u] = bbox(s.boundingBox);
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, top = Math.max(t, ceil), end = Math.min(u, floor);
      /* a stroke can stick out of Vision's box, but only an unbroken one: past an empty row it is something else */
      while (top > Math.max(t - 4, ceil) && inkIn(a, top - 1, b, top - 1)) top--;
      while (end < Math.min(u + 8, floor) && inkIn(a, end + 1, b, end + 1)) end++;
      for (let y = top; y <= end; y++) for (let x = a; x <= b; x++) if (isInk(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) { x0 = a; x1 = b; y0 = t; y1 = u; }
      letters.push({ c: s.text[0], x0, x1, y0, y1, i: wi });
    } });
    const flatAll = letters.filter(l => !'קןףץךל'.includes(l.c)), flat = flatAll.length ? flatAll : letters;
    const base = med(flat.map(l => l.y1)), topY = med(flat.map(l => l.y0)), xh = base - topY;
    if (xh < 7) return null;   // too small to place marks: the line falls back to retyping
    const fit = flat.length >= 4 ? flat : letters, mid = l => (l.x0 + l.x1) / 2;
    const mx = fit.reduce((s, l) => s + mid(l), 0) / fit.length;
    const slope = fit.reduce((s, l) => s + (mid(l) - mx) * (l.y1 - base), 0) / (fit.reduce((s, l) => s + (mid(l) - mx) ** 2, 0) || 1);
    if (Math.abs(slope) > .15) return null;
    const baseAt = x => base + slope * (x - mx);

    /* stroke width: the typical run of ink. Dots follow the weight of the type */
    const runs = [];
    for (let y = topY + (xh >> 2); y < base - (xh >> 2); y += 3) { let n = 0; for (let x = X0; x <= X1; x++) { if (isInk(x, y)) n++; else { if (n > 1) runs.push(n); n = 0; } } }
    const sw = runs.length ? med(runs) : xh * .12;
    /* room under the line, until the paper changes: marks shrink to stay inside a colored band */
    let room = xh * 3;
    for (let d = 2; d < xh * 3; d++) {
      let off = 0;
      for (const l of flat) { const x = Math.round(mid(l)), y = Math.round(baseAt(x) + d); if (y >= H || x < 0 || x >= W || dist(at(x, y), bg) > 60) off++; }
      if (off > flat.length * .5) { room = d; break; }
    }
    if (room < xh * .18) return null;   // something sits right under the line: no place for the marks
    const r = Math.max(xh * .045, Math.min(Math.max(xh * .062, Math.min(sw * .44, xh * .1)), (room - 3) / 5.6));
    const gap = r * (room < r * 6.5 ? 1.3 : 1.9), rad = Math.ceil(r + 1), step = Math.max(1, r * .4);
    /* the closest empty spot to where a dot wants to be */
    const free = (cx, cy, wx, wy) => {
      let best = null, bd = 1e9;
      for (let y = cy - wy; y <= cy + wy; y += step) for (let x = cx - wx; x <= cx + wx; x += step) {
        const d = Math.hypot(x - cx, (y - cy) * .8);
        if (d < bd && !inkIn(Math.round(x) - rad, Math.round(y) - rad, Math.round(x) + rad, Math.round(y) + rad)) { bd = d; best = [x, y]; }
      }
      return best;
    };
    const P = v => +(v * k).toFixed(2), pt = p => [P(p[0]), P(p[1])];
    return {
      ink, inks, bg, r: P(r), xh: P(xh), gap: P(gap), base: P(base), mx: P(mx), slope: +slope.toFixed(4),
      letters: letters.map(l => {
        const cx = mid(l), w = l.x1 - l.x0, my = (l.y0 + l.y1) / 2, o = { c: l.c, i: l.i, x0: P(l.x0), x1: P(l.x1) };
        const dg = free(cx, my, w * .4, xh * .36);
        o.dg = dg ? pt(dg) : [...pt([cx, my]), sw > r * 3 ? 2 : 1];   // no empty spot: a hole in heavy type, a dot with a halo of paper in thin type
        o.ho = pt((l.c === 'ו' ? free(cx, l.y0 - gap, w * .4 + r, r * 1.5) : free(l.x0 + r * .5, l.y0 - gap, r * 3, r * 2)) || [cx, l.y0 - gap]);
        if (l.c === 'ו') o.su = pt(free(l.x0 - r * 1.15, my, r * 1.2, xh * .25) || [l.x0 - r * 1.15, my]);
        if (l.c === 'ש') {
          o.sh = pt(free(l.x1 - r, l.y0 - gap, r * 2, r * 1.5) || [l.x1, l.y0 - gap]);
          o.si = pt(free(l.x0 + r, l.y0 - gap, r * 2, r * 1.5) || [l.x0, l.y0 - gap]);
        }
        return o;
      }),
    };
  }

  /* the shape of one mark. (x, y) is the point it hangs from: the top of the row under the letter, or the dot itself */
  function draw(m, x, y, r, W2) {
    const dots = [], bars = [], s = r * 2.6, lw = r * 1.5;
    const dot = (a, b, q = 1) => dots.push([a, b, +(r * q).toFixed(2)]);
    const bar = (a, b, w) => bars.push([a - w / 2, b, a + w / 2, b, lw]);
    const stem = (a, b) => bars.push([a, b, a, b + r * 1.9, lw]);
    switch (m) {
      case '\u05B7': bar(x, y, W2); break;                                                  // patah
      case '\u05B8': bar(x, y, W2); stem(x, y); break;                                      // kamatz
      case '\u05B5': dot(x - s * .6, y); dot(x + s * .6, y); break;                         // tzere
      case '\u05B6': dot(x - s * .6, y); dot(x + s * .6, y); dot(x, y + s * .95); break;    // segol
      case '\u05B0': dot(x, y); dot(x, y + s * .95); break;                                 // sheva
      case '\u05BB': dot(x + s * .8, y); dot(x, y + s * .5); dot(x - s * .8, y + s); break; // kubutz
      /* hataf: the sheva sits on the right of the vowel */
      case '\u05B2': bar(x - s * .55, y, W2 * .8); dot(x + W2 * .55, y); dot(x + W2 * .55, y + s * .95); break;
      case '\u05B1': dot(x - s * .9, y); dot(x + s * .1, y); dot(x - s * .4, y + s * .95); dot(x + s, y); dot(x + s, y + s * .95); break;
      case '\u05B3': bar(x - s * .55, y, W2 * .8); stem(x - s * .55, y); dot(x + W2 * .55, y); dot(x + W2 * .55, y + s * .95); break;
      case '\u05BC': dot(x, y, .9); break;                                                  // dagesh, shuruk
      default: dot(x, y);                                                                   // hirik, holam, shin dots
    }
    return { dots, bars };
  }
  /* the middle of a shape, where a finger or the mouse grabs it */
  function centre(sh) {
    const xs = [], ys = [];
    for (const d of sh.dots) { xs.push(d[0]); ys.push(d[1]); }
    for (const b of sh.bars) { xs.push(b[0], b[2]); ys.push(b[1], b[3]); }
    return xs.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : null;
  }

  /* lines: what measure() stored for a field. cs: its letters as [{b, m:[marks]}], in order.
     hand: what the person changed by hand, as {"line:letter": {mark: {d:[dx,dy], c:color, z:size}}, "s<line>": size}.
     A mark's own size (z) multiplies its line's size, so one mark can be bigger than its neighbours.
     Returns one object per mark, or null when the letters no longer match the picture. */
  function items(lines, cs, hand) {
    hand = hand || {};
    const out = [];
    out.refs = {};
    let j = 0;
    for (let li = 0; li < lines.length; li++) {
      const g = lines[li], q = hand['s' + li] || 1, r = g.r * q, W2 = g.xh * .34 * q;
      for (let k = 0; k < g.letters.length; k++) {
        const L = g.letters[k], c = cs[j];
        if (!c || c.b !== L.c) {
          if ('ויא'.includes(L.c)) continue;   // defective spelling dropped this letter: it just gets no marks
          return null;
        }
        j++;
        const key = li + ':' + k, h = hand[key] || {}, ink = (g.inks && g.inks[L.i]) || g.ink;
        out.refs[key] = c;
        const cx = (L.x0 + L.x1) / 2, w = L.x1 - L.x0, by = g.base + g.slope * (cx - g.mx) + g.gap * q + r * .4;
        const ux = L.c === 'ק' ? cx + w * .14 : 'רד'.includes(L.c) ? cx + w * .12 : 'ויז'.includes(L.c) ? L.x1 - w * .35 : cx;
        for (const m of c.m) {
          let x = ux, y = by;
          if (m === '\u05B9' || m === '\u05BA') [x, y] = L.ho;
          else if (m === '\u05C1' || m === '\u05C2') { const p = m === '\u05C1' ? L.sh : L.si; if (!p) continue; [x, y] = p; }
          else if (m === '\u05BC') [x, y] = L.su || L.dg;
          const o = h[m] || {}, [dx, dy] = o.d || [0, 0], moved = !!(dx || dy), z = o.z || 1, rz = r * z;
          const sh = draw(m, x + dx, y + dy, rz, W2 * z);
          let halos = [];
          if (m === '\u05BC' && !L.su && L.dg[2]) {
            /* no empty spot inside the letter. Once moved by hand it may sit anywhere, so it stays a dot */
            if (L.dg[2] === 2 && !moved) { sh.dots = []; halos = [[x, y, rz]]; }
            else halos = [[x + dx, y + dy, +(rz * 1.5).toFixed(2)]];
          }
          const mid = centre(sh) || [x + dx, y + dy];
          out.push({ id: key + m, li, k, key, m, ti: c.ti, ci: c.ci, x: mid[0], y: mid[1], dx, dy, r: rz, z, color: o.c || ink, ink, bg: g.bg, dots: sh.dots, bars: sh.bars, halos });
        }
      }
    }
    return j === cs.length ? out : null;
  }

  /* a mark placed freely on the picture, not tied to any letter */
  function free(f) {
    const sh = draw(f.m, f.x, f.y, f.r, f.r * 5.6), mid = centre(sh) || [f.x, f.y];
    return { id: f.id, m: f.m, free: true, x: mid[0], y: mid[1], dx: 0, dy: 0, r: f.r, color: f.color, bg: f.bg, dots: sh.dots, bars: sh.bars, halos: [] };
  }

  /* what the engine draws. The first group is empty on purpose: an all-bare line must still count as "has marks" */
  const toGroups = list => [{ color: [0, 0, 0], bg: [255, 255, 255], dots: [], bars: [], halos: [] }, ...list.map(({ color, bg, dots, bars, halos }) => ({ color, bg, dots, bars, halos }))];
  function marks(lines, cs, hand) { const it = items(lines, cs, hand); return it && toGroups(it); }

  root.OverlayNikud = { measure, marks, items, free, toGroups };
})(typeof self !== 'undefined' ? self : globalThis);
