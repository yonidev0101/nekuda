/* Editing on the picture itself. The page shows the untouched image and everything on it is a separate
   shape on top, the same shapes the download draws, so what is seen here is what is saved.
   Four tools: nikud (the marks), word (a word as it was read), text (new text) and area (a part of the picture).
   A mark on a letter belongs to the text: changing it changes the word. Its position, color and size live in
   f.hand. A mark on an empty spot is free (S.free). New text and covers are objects (S.objs). */
(function () {
  const svg = $('#cv'), bar = $('#cvBar'), say = $('#cvSay'), loupe = $('#cvLoupe');
  /* tool: what a tap on the picture means now. 'nik' is selecting; the others are entered from a selection
     (a long press on a word, a tap on added text) or from "+", and return to it.
     panel: the open panel of a mark selection. adding: a mark is being added. armText: the next tap writes text. */
  const C = { on: false, tool: 'nik', sel: null, arm: null, obj: null, word: null, area: null, panel: null, multi: false, adding: null, armText: false };
  let resizing = null, lp = null;
  const SHOW = [...VOWELS.slice(0, 8), [DAGESH, 'דגש']], RARE = [...VOWELS.slice(8), [SHIN, 'שי״ן'], [SIN, 'שׂי״ן']];
  const isVowel = m => VOWELS.some(v => v[0] === m);
  let list = [], drag = null, band = null, dropAt = 0, nudged = 0, more = false, typed = false, nikT = 0;

  const available = () => S.kind === 'pdf' && !S.ovOff && S.fields.some(f => f.overlay || f.ovPage);
  const size = () => S.sizes && S.sizes[S.page];
  const fieldOf = id => S.fields.find(f => f.id === id);
  const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const tick = () => { try { navigator.vibrate?.(8); } catch {} };
  const objs = () => (S.objs = S.objs || []);
  const objOf = id => objs().find(o => o.id === id);
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  /* ---------- what is on this page ---------- */
  function collect() {
    list = [];
    for (const f of S.fields) {
      if (f.page !== S.page || f.on === false) continue;
      for (const it of fieldItems(f) || []) list.push({ ...it, f: f.id, id: f.id + '/' + it.id });
    }
    for (const x of S.free || []) if (x.page === S.page) list.push(OverlayNikud.free(x));
  }
  const selected = () => C.sel && C.sel.mark ? list.find(i => i.id === C.sel.mark) : null;
  const targets = () => C.sel && C.sel.many ? list.filter(i => C.sel.many.includes(i.id)) : selected() ? [selected()] : [];

  /* ---------- drawing ---------- */
  function shape(i) {
    const c = hex(i.color), bg = hex(i.bg);
    return i.halos.map(h => `<circle cx="${h[0]}" cy="${h[1]}" r="${h[2]}" fill="${bg}"/>`).join('')
      + i.dots.map(d => `<circle cx="${d[0]}" cy="${d[1]}" r="${d[2]}" fill="${c}"/>`).join('')
      + i.bars.map(b => `<line x1="${b[0]}" y1="${b[1]}" x2="${b[2]}" y2="${b[3]}" stroke="${c}" stroke-width="${b[4]}" stroke-linecap="round"/>`).join('');
  }
  const textLines = o => (o.nik !== false && o.voc ? o.voc : o.text).split('\n');
  function objHtml(o) {
    if (o.type === 'cover') { const [a, b, c, d] = o.rect; return `<rect class="cv-cover" data-obj="${o.id}" x="${a}" y="${b}" width="${c - a}" height="${d - b}" fill="${hex(o.color)}"/>`; }
    const t = textLines(o).map((l, i) => `<text x="${o.x}" y="${o.y + i * o.size * 1.35}" font-size="${o.size}" font-weight="${o.bold ? 700 : 400}" fill="${hex(o.color)}">${esc(l)}</text>`).join('');
    return `<g class="cv-txt" data-obj="${o.id}">${t}</g>`;
  }
  function paint() {
    const sz = size();
    if (!C.on || !sz) return;
    collect();
    if (C.sel && C.sel.mark && !selected()) C.sel = null;
    if (C.obj && !objOf(C.obj)) C.obj = null;
    const px = svg.getBoundingClientRect().width / sz[0] || 1;   // screen pixels per page point
    const grab = (isPhone() ? 18 : 12) / px;
    svg.setAttribute('viewBox', `0 0 ${sz[0]} ${sz[1]}`);
    svg.dataset.tool = C.tool;
    const mine = objs().filter(o => o.page === S.page);
    const many = targets(), letter = C.sel && C.sel.letter;
    let extra = '';
    if (letter) {
      const f = fieldOf(letter.f), g = f.overlay[letter.li], L = g.letters[letter.k], pad = g.xh * .12;
      extra = `<rect class="cv-let" x="${L.x0 - pad}" y="${g.base - g.xh - pad}" width="${L.x1 - L.x0 + pad * 2}" height="${g.xh + pad * 2}" rx="${pad}"/>`;
    }
    const ring = i => `<circle class="cv-ring" cx="${i.x}" cy="${i.y}" r="${Math.max(i.r * 3.4, 9 / px)}"/>`;
    svg.innerHTML = mine.filter(o => o.type === 'cover').map(objHtml).join('') + extra + list.map(i => {
      const on = many.includes(i) || (letter && i.f === letter.f && i.key === letter.li + ':' + letter.k);
      return `<g data-id="${esc(i.id)}">${on ? ring(i) : ''}${shape(i)}<circle class="cv-hit" cx="${i.x}" cy="${i.y}" r="${Math.max(i.r * 2.4, grab)}"/></g>`;
    }).join('') + mine.filter(o => o.type === 'text').map(objHtml).join('');
    /* text is hit by its whole box, not only its strokes */
    svg.querySelectorAll('.cv-txt').forEach(g => {
      const b = g.getBBox(), r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'), pad = 4 / px;
      for (const [k, v] of [['x', b.x - pad], ['y', b.y - pad], ['width', b.width + pad * 2], ['height', b.height + pad * 2]]) r.setAttribute(k, v);
      r.setAttribute('class', g.dataset.obj === C.obj ? 'cv-box on' : 'cv-box');
      g.prepend(r);
    });
    const cov = C.obj && objOf(C.obj);
    if (cov && cov.type === 'cover') outline(cov.rect, 'cv-box on');
    if (C.word) { const b = wordBox(fieldOf(C.word.f), C.word.i); if (b) outline(b, 'cv-word'); }
    if (C.area) outline(C.area, 'cv-band');
    const hb = !drag && handleBox();
    if (hb) {
      if (many.length > 1) outline(hb, 'cv-box on');
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      for (const [k, v] of [['cx', hb[0]], ['cy', hb[3]], ['r', (isPhone() ? 12 : 8) / px]]) c.setAttribute(k, v);
      c.setAttribute('class', 'cv-handle'); svg.appendChild(c);
    }
    paintBar();
  }
  function outline(b, cls) {
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [k, v] of [['x', b[0]], ['y', b[1]], ['width', b[2] - b[0]], ['height', b[3] - b[1]]]) r.setAttribute(k, v);
    r.setAttribute('class', cls); r.style.pointerEvents = 'none';
    svg.appendChild(r);
    return r;
  }
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  function paintBar() {
    const idle = C.tool === 'nik' && !C.arm && !C.sel && C.adding !== 'mark';
    show('#cvIdle', idle);
    show('#cvNik', C.tool === 'nik' && !idle);
    for (const [id, t] of [['#cvWordP', 'word'], ['#cvTextP', 'text'], ['#cvAreaP', 'area']]) show(id, C.tool === t);
    if (C.tool === 'nik' && !idle) paintNik();
    else if (C.tool === 'word') paintWord();
    else if (C.tool === 'text') paintText();
    else if (C.tool === 'area') paintArea();
    $('#cvMulti').classList.toggle('on', !!C.multi);
    $('#cvIdleSay').textContent = C.multi ? 'גררו מלבן סביב הסימנים שתרצו לבחור' : 'לחצו על סימן, על אות או על טקסט כדי לערוך אותם. לחיצה ארוכה על מילה פותחת אותה.';
    svg.classList.toggle('multi', !!C.multi);
    paintFloat();
  }
  /* where the selection is on the page, in page points */
  /* never tighter than the selection ring, so the handle stands clear of it on the smallest mark */
  const pad = i => Math.max(i.r * 3.4, (isPhone() ? 20 : 14) / (svg.getBoundingClientRect().width / (size() || [1])[0] || 1));
  const boxOf = its => its.length ? [Math.min(...its.map(i => i.x - pad(i))), Math.min(...its.map(i => i.y - pad(i))), Math.max(...its.map(i => i.x + pad(i))), Math.max(...its.map(i => i.y + pad(i)))] : null;
  function objBox(o) {
    if (!o) return null;
    if (o.type === 'cover') return o.rect;
    const g = [...svg.querySelectorAll('[data-obj]')].find(n => n.dataset.obj === o.id);
    try { const b = g.getBBox(); return [b.x, b.y, b.x + b.width, b.y + b.height]; } catch { return null; }
  }
  /* what the handle resizes: the selected marks, or the selected text or cover */
  const handleBox = () => C.tool === 'nik' && targets().length ? boxOf(targets()) : C.tool === 'text' && C.obj ? objBox(objOf(C.obj)) : null;
  /* a small bar over the selection, for what is done to it as a whole */
  function paintFloat() {
    const fl = $('#cvFloat'), sz = size(), all = targets(), o = C.tool === 'text' && C.obj && objOf(C.obj), l = C.tool === 'nik' && !all.length && C.sel && C.sel.letter;
    let box = null;
    if (C.tool === 'nik' && all.length) box = boxOf(all);
    else if (l) { const g = fieldOf(l.f).overlay[l.li], L = g.letters[l.k]; box = [L.x0, g.base - g.xh, L.x1, g.base]; }
    else if (o) box = objBox(o);
    if (!box || !sz || drag || resizing) { fl.classList.add('hidden'); return; }
    show('#cvFWord', !!l); show('#cvDup', (all.length === 1 && !!all[0].free) || (!!o && o.type === 'text')); show('#cvDel', all.length > 0 || !!o);
    const below = box[1] / sz[1] < .07;
    fl.style.left = ((box[0] + box[2]) / 2 / sz[0] * 100) + '%';
    fl.style.top = ((below ? box[3] : box[1]) / sz[1] * 100) + '%';
    fl.classList.toggle('below', below);
    fl.classList.remove('hidden');
  }
  function paintNik() {
    const all = targets(), it = selected() || (all.length === 1 ? all[0] : null), letter = C.sel && C.sel.letter, n = all.length, any = n > 0 || !!letter;
    if (C.arm || any) pref.set('cvHint', '1');
    /* a rare mark that is in use stays in view */
    const rare = RARE.some(([m]) => C.arm === m || (it && it.m === m) || (letter && letterMarks(letter).includes(m)));
    $('#cvPal').classList.toggle('open', more || rare);
    /* the tiles show the letter being worked on, so the choice is seen as it will look */
    const on = it && !it.free ? fieldOf(it.f).overlay[it.li].letters[it.k] : letter ? fieldOf(letter.f).overlay[letter.li].letters[letter.k] : null;
    const base = on && /[א-ת]/.test(on.c) ? on.c : 'ב';
    document.querySelectorAll('#cvPal [data-m]').forEach(b => {
      const m = b.dataset.m;
      b.querySelector('span').textContent = (m === SHIN || m === SIN ? 'ש' : base) + m;
      b.classList.toggle('on', C.arm === m || (it ? it.m === m : !!letter && letterMarks(letter).includes(m)));
    });
    say.textContent = C.arm ? 'לחצו על אות או על מקום פנוי בתמונה'
      : n > 1 ? `${n} סימנים נבחרו`
      : it ? (C.panel === 'mark' ? 'בחרו סימן אחר במקומו' : 'גררו כדי להזיז, ומשכו את הנקודה הלבנה כדי לשנות גודל')
      : letter ? 'בחרו סימן להוספה לאות, או לחצו שוב כדי להסיר'
      : 'בחרו סימן, ואז לחצו על אות או על מקום בתמונה';
    say.classList.toggle('hidden', !say.textContent);
    const tabs = n > 0, panel = tabs ? C.panel : 'mark';
    show('#cvMarkTabs', tabs);
    show('#cvPanelMark', panel === 'mark'); show('#cvPanelSize', tabs && panel === 'size'); show('#cvPanelPos', tabs && panel === 'pos');
    document.querySelectorAll('#cvMarkTabs [data-panel]').forEach(b => { const on = b.dataset.panel === C.panel; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    show('#cvSelLine', all.some(i => !i.free));
    show('#cvAuto', n === 1 && !it.free); show('#cvLine', n === 1 && !it.free);
    const sized = sizedTargets();
    if (sized.length) {
      const v = Math.round(sizeOf(sized[0]) * 100);
      $('#cvSizeT').textContent = v + '%';
      if (document.activeElement !== $('#cvSizeR')) $('#cvSizeR').value = v;
      $('#cvColDot').style.background = hex(sized[0].color);
    }
  }
  function letterMarks(l) {
    const f = fieldOf(l.f), ref = refOf(l);
    return ref ? splitWord(f.tokens[ref.ti].v)[ref.ci].m : [];
  }
  function refOf(l) { const it = fieldItems(fieldOf(l.f)); return it && it.refs[l.li + ':' + l.k]; }

  /* ---------- changing marks ---------- */
  function changed() { markDirty(); paint(); }
  function handOf(f, key, m) { f.hand = f.hand || {}; f.hand[key] = f.hand[key] || {}; return f.hand[key][m] = f.hand[key][m] || {}; }
  function tidy(f, key, m) {
    const h = f.hand && f.hand[key];
    if (h && h[m] && !h[m].d && !h[m].c && !h[m].z) delete h[m];
    if (h && !Object.keys(h).length) delete f.hand[key];
    if (f.hand && !Object.keys(f.hand).length) f.hand = null;
  }
  function freeOf(it) { return (S.free || []).find(x => x.id === it.id); }
  function moveBy(it, dx, dy, snap) {
    if (it.free) { const x = freeOf(it); x.x += dx; x.y += dy; return; }
    const f = fieldOf(it.f), o = handOf(f, it.key, it.m), d = o.d || [0, 0];
    o.d = [+(d[0] + dx).toFixed(2), +(d[1] + dy).toFixed(2)];
    /* close to where it belongs, it clicks back into place */
    if (snap && Math.hypot(o.d[0], o.d[1]) < it.r * .9) delete o.d;
    else if (!o.d[0] && !o.d[1]) delete o.d;
    tidy(f, it.key, it.m);
    drawField(f);
  }
  /* a letter's marks are part of the word, so the text panel follows */
  function setLetter(f, ref, fn) {
    const t = f.tokens[ref.ti], cs = splitWord(t.v);
    cs[ref.ci].m = fn(cs[ref.ci].m);
    t.v = cs.map(c => c.b + c.m.join('')).join('');
    t.edited = t.v !== t.v0; t.check = false;
    if (!t.opts.includes(t.v)) t.opts = [t.v, ...t.opts];
    drawField(f); updateStats();
  }
  function putOnLetter(l, m) {
    const f = fieldOf(l.f), ref = refOf(l), L = f.overlay[l.li].letters[l.k];
    if (!ref) { toast('האות הזו לא נכתבת בכתיב הנוכחי'); return false; }
    if ((m === SHIN || m === SIN) && L.c !== 'ש') { toast('הנקודה הזו מתאימה רק לאות ש'); return false; }
    pushHistory();
    setLetter(f, ref, ms => {
      if (ms.includes(m)) return ms.filter(x => x !== m);   // pressing a mark the letter has takes it off
      const rest = ms.filter(x => !(isVowel(m) && isVowel(x)) && !((m === SHIN || m === SIN) && (x === SHIN || x === SIN)));
      return [...rest, m];
    });
    return true;
  }
  function swapMark(it, m) {
    if (it.m === m) return;
    pushHistory();
    if (it.free) { freeOf(it).m = m; C.sel = { mark: it.id }; changed(); return; }
    const f = fieldOf(it.f), L = f.overlay[it.li].letters[it.k];
    if ((m === SHIN || m === SIN) && L.c !== 'ש') { H.past.pop(); syncUndo(); toast('הנקודה הזו מתאימה רק לאות ש'); return; }
    const old = f.hand && f.hand[it.key] && f.hand[it.key][it.m];
    if (old) { delete f.hand[it.key][it.m]; f.hand[it.key][m] = old; }
    setLetter(f, it, ms => ms.map(x => x === it.m ? m : x).filter((x, i, a) => a.indexOf(x) === i && !(isVowel(m) && isVowel(x) && x !== m)));
    C.sel = { mark: it.f + '/' + it.key + m }; changed();
  }
  function removeMarks(all) {
    if (!all.length) return;
    pushHistory();
    for (const it of all) {
      if (it.free) { S.free = S.free.filter(x => x.id !== it.id); continue; }
      const f = fieldOf(it.f);
      if (f.hand && f.hand[it.key]) { delete f.hand[it.key][it.m]; tidy(f, it.key, it.m); }
      setLetter(f, it, ms => ms.filter(x => x !== it.m));
    }
    C.sel = null; changed();
  }

  /* color and size for a mark placed on a spot nothing was measured: read them from the picture there */
  function pixels(box) {
    const sz = size(), img = $('#pvImg'), k = img.naturalWidth / sz[0], w = Math.max(1, Math.round((box[2] - box[0]) * k)), h = Math.max(1, Math.round((box[3] - box[1]) * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, -box[0] * k, -box[1] * k);
    return g.getImageData(0, 0, w, h);
  }
  function bins(d, step) {
    const m = new Map();
    for (let i = 0; i < d.length; i += step) { const key = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4, e = m.get(key) || { n: 0, c: [d[i], d[i + 1], d[i + 2]] }; e.n++; m.set(key, e); }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }
  function sample(x, y) {
    const sz = size(), f = S.fields.find(k => k.page === S.page && k.rect && x >= k.rect[0] && x <= k.rect[2] && y >= k.rect[1] - 6 && y <= k.rect[3] + 6);
    const box = f ? f.rect : [x - 24, y - 16, x + 24, y + 16];
    const rs = S.fields.filter(k => k.page === S.page && k.overlay).flatMap(k => k.overlay.map(g => g.r)).sort((a, b) => a - b);
    const r = f ? Math.max(.4, (f.rect[3] - f.rect[1]) * .055) : rs[rs.length >> 1] || sz[1] * .003;
    let ink = [0, 0, 0], bg = [255, 255, 255];
    try {
      const all = bins(pixels(box).data, 8), far = p => Math.hypot(p[0] - all[0].c[0], p[1] - all[0].c[1], p[2] - all[0].c[2]);
      bg = all[0].c;
      const best = all.filter(e => e.n > 2).map(e => e.c).sort((a, b) => far(b) - far(a))[0];
      ink = best && far(best) > 50 ? best : (bg[0] + bg[1] + bg[2] > 380 ? [0, 0, 0] : [255, 255, 255]);
    } catch {}
    return { r: +r.toFixed(2), color: ink, bg };
  }
  /* the color around an area: what a cover over it should be */
  function around(b) {
    try {
      const t = 2, sides = [[b[0], b[1] - t, b[2], b[1]], [b[0], b[3], b[2], b[3] + t], [b[0] - t, b[1], b[0], b[3]], [b[2], b[1], b[2] + t, b[3]]];
      return bins(sides.flatMap(s => [...pixels(s).data]), 4)[0].c;
    } catch { return [255, 255, 255]; }
  }
  function place(x, y, m) {
    pushHistory();
    S.free = S.free || [];
    const id = newId('free');
    S.free.push({ id, page: S.page, m, x: +x.toFixed(2), y: +y.toFixed(2), ...sample(x, y) });
    C.sel = { mark: id }; C.arm = null; changed();
  }

  /* ---------- objects: new text and covers ---------- */
  function addText(x, y) {
    const sz = size(), s = sample(x, y), rs = S.fields.filter(k => k.page === S.page && k.overlay).flatMap(k => k.overlay.map(g => g.xh)).sort((a, b) => a - b);
    const o = { id: newId('t'), page: S.page, type: 'text', x: +x.toFixed(2), y: +y.toFixed(2), size: +((rs[rs.length >> 1] || sz[1] * .018) / .6).toFixed(1), bold: false, color: s.color, text: 'טקסט חדש', voc: '', nik: true };
    pushHistory(); objs().push(o); C.obj = o.id; typed = false; vocalize(o); changed();
    track('act', { v: 'text_add' });
    tick();
    setTimeout(() => { const i = $('#cvTextIn'); i.focus(); i.select(); }, 30);
  }
  /* the text gets its nikud a moment after typing stops */
  function vocalize(o) {
    clearTimeout(nikT);
    if (o.nik === false) return;
    nikT = setTimeout(async () => {
      try {
        const want = o.text, lines = want.split('\n'), res = await dictaAll(lines.map(l => l || ' '));
        if (o.text !== want) return;
        o.voc = res.map(d => toTokens(d).map(t => t.v).join('')).join('\n');
        changed();
      } catch { toast('הניקוד של הטקסט נכשל. בדקו את החיבור'); }
    }, 450);
  }
  function delObj(id) { pushHistory(); S.objs = objs().filter(o => o.id !== id); C.obj = null; changed(); }
  function moveObj(o, dx, dy) {
    if (o.type === 'cover') o.rect = [o.rect[0] + dx, o.rect[1] + dy, o.rect[2] + dx, o.rect[3] + dy];
    else { o.x += dx; o.y += dy; }
  }
  function dupObj(o) {
    const n = { ...JSON.parse(JSON.stringify(o)), id: newId('o') };
    pushHistory(); moveObj(n, 12, 12); objs().push(n); C.obj = n.id; changed();
  }

  /* ---------- pointer ---------- */
  function toPage(e) {
    const r = svg.getBoundingClientRect(), sz = size();
    return { x: (e.clientX - r.left) / r.width * sz[0], y: (e.clientY - r.top) / r.height * sz[1] };
  }
  function letterAt(p) {
    for (const f of S.fields) {
      if (f.page !== S.page || !f.overlay || f.on === false || !fieldItems(f)) continue;
      for (let li = 0; li < f.overlay.length; li++) {
        const g = f.overlay[li];
        if (p.y < g.base - g.xh * 1.15 || p.y > g.base + g.xh * .45) continue;
        const k = g.letters.findIndex(L => p.x >= L.x0 - 1 && p.x <= L.x1 + 1);
        if (k >= 0) return { f: f.id, li, k };
      }
    }
    return null;
  }
  function startBand(e) {
    const p = toPage(e);
    band = { x: p.x, y: p.y, cx: e.clientX, cy: e.clientY, moved: false, el: null };
    svg.setPointerCapture(e.pointerId);
  }
  svg.addEventListener('pointerdown', e => {
    if (e.target.classList.contains('cv-handle')) { startResize(e); return; }
    if (C.tool === 'area') { e.preventDefault(); C.area = null; paint(); startBand(e); return; }
    const og = e.target.closest?.('[data-obj]');
    if (og) {
      const o = objOf(og.dataset.obj), p = toPage(e); if (!o) return;
      e.preventDefault();
      if (C.tool !== 'text') C.tool = 'text';
      C.obj = o.id; C.sel = null; C.arm = null; typed = false; paint(); tick();
      drag = { o, x: p.x, y: p.y, cx: e.clientX, cy: e.clientY, moved: false, g: [...svg.children].find(n => n.dataset.obj === o.id) };
      svg.setPointerCapture(e.pointerId);
      return;
    }
    if (!e.target.classList.contains('cv-hit')) {
      if (C.tool === 'nik' && !C.arm) holdForWord(e);
      if (C.tool === 'nik' && (e.pointerType === 'mouse' || C.multi)) startBand(e);   // on a phone one finger scrolls, unless selecting many
      return;
    }
    /* a mark is selected from wherever the person was */
    if (C.tool !== 'nik') { closeText(); C.tool = 'nik'; C.obj = null; C.word = null; C.armText = false; }
    const p = toPage(e);
    /* marks sit close together: the nearest one wins, not the one drawn last */
    const it = list.reduce((a, b) => Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a);
    /* the grab area is generous, but a press inside a letter and off the mark itself means the letter */
    const px = svg.getBoundingClientRect().width / size()[0];
    if (letterAt(p) && Math.hypot(it.x - p.x, it.y - p.y) > Math.max(it.r * 2.2, 5 / px)) { if (C.tool === 'nik' && !C.arm) holdForWord(e); return; }
    e.preventDefault();
    const group = C.sel && C.sel.many && C.sel.many.includes(it.id) ? targets() : null;
    if (!group) { if (!C.sel || C.sel.mark !== it.id) C.panel = null; C.sel = { mark: it.id }; }
    C.adding = null;
    C.arm = null; paint(); tick();
    const ids = (group || [it]).map(i => i.id);
    drag = { its: group || [it], it, x: p.x, y: p.y, cx: e.clientX, cy: e.clientY, moved: false, touch: e.pointerType === 'touch', gs: [...svg.children].filter(n => ids.includes(n.dataset.id)) };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) { clearTimeout(lp.t); lp = null; }
    if (resizing) { moveResize(e); return; }
    if (band) {
      if (!band.moved && Math.hypot(e.clientX - band.cx, e.clientY - band.cy) < 6) return;
      band.moved = true;
      const p = toPage(e), b = [Math.min(band.x, p.x), Math.min(band.y, p.y), Math.max(band.x, p.x), Math.max(band.y, p.y)];
      band.el?.remove(); band.el = outline(b, 'cv-band'); band.b = b;
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 3) return;
    drag.moved = true;
    const p = toPage(e), t = `translate(${p.x - drag.x} ${p.y - drag.y})`;
    if (drag.o) drag.g?.setAttribute('transform', t);
    else { drag.gs.forEach(g => g.setAttribute('transform', t)); if (drag.touch) lens(e, drag.it, p.x - drag.x, p.y - drag.y); }
  });
  /* the finger hides what it moves: a lens above it shows the spot, magnified */
  function lens(e, it, dx, dy) {
    const sz = size(), img = $('#pvImg'), D = 132, px = svg.getBoundingClientRect().width / sz[0], z = px * 3, pts = D / z;
    const cx = it.x + dx, cy = it.y + dy, k = img.naturalWidth / sz[0], g = loupe.getContext('2d');
    loupe.width = loupe.height = D;
    g.fillStyle = '#fff'; g.fillRect(0, 0, D, D);
    g.drawImage(img, (cx - pts / 2) * k, (cy - pts / 2) * k, pts * k, pts * k, 0, 0, D, D);
    const X = v => (v + dx - cx) * z + D / 2, Y = v => (v + dy - cy) * z + D / 2;
    g.fillStyle = g.strokeStyle = hex(it.color); g.lineCap = 'round';
    for (const d of it.dots) { g.beginPath(); g.arc(X(d[0]), Y(d[1]), d[2] * z, 0, 7); g.fill(); }
    for (const b of it.bars) { g.lineWidth = b[4] * z; g.beginPath(); g.moveTo(X(b[0]), Y(b[1])); g.lineTo(X(b[2]), Y(b[3])); g.stroke(); }
    loupe.style.left = Math.max(8, Math.min(innerWidth - D - 8, e.clientX - D / 2)) + 'px';
    loupe.style.top = Math.max(8, e.clientY - D - 56) + 'px';
    loupe.classList.remove('hidden');
  }
  function dropBand() {
    const b = band; band = null;
    b.el?.remove();
    if (!b.moved) return;
    dropAt = Date.now();
    if (C.tool === 'area') { C.area = b.b.map(v => +v.toFixed(2)); paint(); return; }
    C.multi = false; pickIn(b.b);
  }
  function pickIn(b) {
    const ids = list.filter(i => i.x >= b[0] && i.x <= b[2] && i.y >= b[1] && i.y <= b[3]).map(i => i.id);
    C.sel = ids.length ? { many: ids } : null; C.tool = 'nik'; C.area = null; paint();
  }
  const dropped = e => {
    if (lp) { clearTimeout(lp.t); lp = null; }
    if (resizing) { resizing = null; dropAt = Date.now(); changed(); return; }
    loupe.classList.add('hidden');
    if (band) return dropBand();
    if (!drag) return;
    const d = drag; drag = null; dropAt = Date.now();
    if (!d.moved || e.type === 'pointercancel') { paint(); return; }
    const p = toPage(e), dx = p.x - d.x, dy = p.y - d.y;
    pushHistory();
    if (d.o) { moveObj(d.o, dx, dy); changed(); return; }
    d.its.forEach(it => moveBy(it, dx, dy, d.its.length === 1));
    /* a free mark dropped on a letter becomes that letter's mark */
    const it = d.it, l = d.its.length === 1 && it.free && letterAt({ x: it.x + dx, y: it.y + dy });
    if (l && refOf(l)) { H.past.pop(); syncUndo(); if (putOnLetter(l, it.m)) { S.free = S.free.filter(x => x.id !== it.id); C.sel = { letter: l }; tick(); } }
    changed();
  };
  svg.addEventListener('pointerup', dropped);
  svg.addEventListener('pointercancel', dropped);
  svg.addEventListener('click', e => {
    if (Date.now() - dropAt < 120) return;   // the click that ends a drag, when the browser sends one
    const p = toPage(e);
    if (C.tool === 'area' || e.target.closest?.('[data-obj]')) return;
    if (C.tool === 'text') { if (C.armText) { C.armText = false; addText(p.x, p.y); } else { closeText(); C.tool = 'nik'; paint(); } return; }
    if (C.tool === 'word') {
      for (const f of S.fields) {
        if (f.page !== S.page) continue;
        const i = tokenAt(f, p.x, p.y);
        if (i != null) { openWord(f, i); return; }
      }
      C.word = null; C.tool = 'nik'; paint(); return;
    }
    const l = letterAt(p);
    C.obj = null;
    if (C.arm) {
      const m = C.arm;
      if (l) { if (putOnLetter(l, m)) { C.arm = null; C.sel = { letter: l }; changed(); } return; }
      place(p.x, p.y, m); return;
    }
    C.sel = l ? { letter: l } : null; C.panel = null;
    if (!l) C.adding = null;
    paint();
  });
  function closeText() { const o = objOf(C.obj); C.obj = null; if (o && o.type === 'text' && !o.text.trim()) S.objs = objs().filter(x => x !== o); }

  /* ---------- the tools ---------- */
  function setTool(t) {
    closeText();
    C.tool = t; C.sel = null; C.arm = null; C.word = null; C.area = null; paint();
  }
  function openWord(f, i) {
    closeText(); C.tool = 'word'; C.word = { f: f.id, i }; C.sel = null; C.obj = null;
    $('#cvWordIn').value = f.tokens[i].rep ? strip(f.tokens[i].rep) : f.tokens[i].w;
    tick(); track('tool', { v: 'word' }); paint();
  }
  /* a long press on a word opens it, as a long press does elsewhere on a phone */
  function holdForWord(e) {
    const p = toPage(e);
    lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
      lp = null;
      for (const f of S.fields) {
        if (f.page !== S.page) continue;
        const i = tokenAt(f, p.x, p.y);
        if (i != null) { band?.el?.remove(); band = null; dropAt = Date.now() + 400; openWord(f, i); return; }
      }
    }, 480) };
  }
  /* the handle: the distance from the selection's middle sets the size, for marks, text and covers alike */
  function startResize(e) {
    e.preventDefault();
    const hb = handleBox(); if (!hb) return;
    const p = toPage(e), c = [(hb[0] + hb[2]) / 2, (hb[1] + hb[3]) / 2], o = C.tool === 'text' && objOf(C.obj);
    resizing = { c, d0: Math.max(.5, Math.hypot(p.x - c[0], p.y - c[1])), sx: e.clientX, sy: e.clientY, pushed: false, o,
      marks: C.tool === 'nik' ? targets().map(it => ({ it, z: it.free ? 0 : (fieldOf(it.f).hand?.[it.key]?.[it.m]?.z || 1), r: it.free ? freeOf(it).r : 0 })) : [],
      size0: o && o.type === 'text' ? o.size : 0, rect0: o && o.type === 'cover' ? [...o.rect] : null };
    svg.setPointerCapture(e.pointerId); tick();
  }
  let rzRaf = 0;
  function moveResize(e) {
    const R = resizing, p = toPage(e);
    if (!R.pushed) { pushHistory(); R.pushed = true; }
    const q = Math.max(.2, Math.min(6, Math.hypot(p.x - R.c[0], p.y - R.c[1]) / R.d0));
    /* outward from the middle grows, inward shrinks: 120 screen pixels double a mark */
    const out = Math.sign(Math.hypot(p.x - R.c[0], p.y - R.c[1]) - R.d0), qm = Math.max(.25, 1 + out * Math.hypot(e.clientX - R.sx, e.clientY - R.sy) / 120);
    const touched = new Set();
    for (const { it, z, r } of R.marks) {
      if (it.free) { const x = freeOf(it); if (!x) continue; x.r0 = x.r0 || r; x.r = +Math.max(x.r0 * .4, Math.min(x.r0 * 3, r * qm)).toFixed(2); continue; }
      const f = fieldOf(it.f), o = handOf(f, it.key, it.m), v = +Math.max(.4, Math.min(3, z * qm)).toFixed(3);
      if (Math.abs(v - 1) < .02) delete o.z; else o.z = v;
      tidy(f, it.key, it.m); touched.add(f);
    }
    if (R.o && R.o.type === 'text') R.o.size = +Math.max(5, Math.min(200, R.size0 * Math.max(.25, 1 + out * Math.hypot(e.clientX - R.sx, e.clientY - R.sy) / 160))).toFixed(1);
    if (R.o && R.o.type === 'cover') { const k = R.rect0; R.o.rect = [Math.min(p.x, k[2] - 4), k[1], k[2], Math.max(p.y, k[1] + 4)]; }
    cancelAnimationFrame(rzRaf);
    rzRaf = requestAnimationFrame(() => { touched.forEach(f => drawField(f)); paint(); });
  }
  /* "+": a mark, text, or an area */
  $('#cvAdd').onclick = () => { tick(); Sheet.show('addSheet'); };
  document.querySelectorAll('#addSheet [data-add]').forEach(b => b.onclick = () => {
    Sheet.hide(true);
    const k = b.dataset.add;
    closeText(); Object.assign(C, { sel: null, obj: null, word: null, area: null, arm: null, multi: false, adding: null, armText: false });
    if (k === 'mark') { C.tool = 'nik'; C.adding = 'mark'; }
    else if (k === 'text') { C.tool = 'text'; C.armText = true; }
    else C.tool = 'area';
    track('tool', { v: k === 'mark' ? 'nik' : k }); paint();
  });
  $('#cvMulti').onclick = () => { C.multi = !C.multi; tick(); paintBar(); };
  /* hold to compare: the nikud steps aside while the finger is down */
  const peek = on => { svg.style.opacity = on ? '0' : ''; $('#cvFloat').style.visibility = on ? 'hidden' : ''; };
  $('#cvPeek').addEventListener('pointerdown', e => { e.preventDefault(); peek(true); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('#cvPeek').addEventListener(ev, () => peek(false)));
  $('#cvPeek').addEventListener('contextmenu', e => e.preventDefault());
  /* the selection's tabs open one panel at a time */
  $('#cvMarkTabs').addEventListener('click', e => { const b = e.target.closest('[data-panel]'); if (!b) return; C.panel = C.panel === b.dataset.panel ? null : b.dataset.panel; tick(); paintBar(); });
  /* the word under a selected letter */
  $('#cvFWord').onclick = () => { const l = C.sel && C.sel.letter, ref = l && refOf(l); if (ref) openWord(fieldOf(l.f), ref.ti); };
  /* back from a word, text or area to selecting */
  bar.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { closeText(); Object.assign(C, { tool: 'nik', word: null, area: null, obj: null, armText: false }); paint(); });

  /* nikud */
  const tile = cls => ([m, n]) => `<button class="${cls}" data-m="${m}" title="${n}" aria-label="${n}"><span class="nk">${m === SHIN || m === SIN ? 'ש' : 'ב'}${m}</span><small>${n}</small></button>`;
  $('#cvPal').innerHTML = SHOW.map(tile('')).join('') + '<button class="cv-more" id="cvMore" aria-label="עוד סימנים"><span>…</span><small>עוד</small></button>' + RARE.map(tile('rare')).join('');
  $('#cvPal').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'cvMore') { more = !more; paintBar(); return; }
    const m = b.dataset.m, it = selected(), l = C.sel && C.sel.letter;
    if (it) swapMark(it, m);
    else if (l) { if (putOnLetter(l, m)) changed(); }
    else { C.arm = C.arm === m ? null : m; C.sel = null; paintBar(); }
  };
  function nudge(dx, dy) {
    const all = targets(); if (!all.length) return;
    if (Date.now() - nudged > 800) pushHistory();
    nudged = Date.now();
    all.forEach(it => moveBy(it, dx, dy)); changed();
  }
  $('#cvPad').onclick = e => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    const [x, y] = b.dataset.n.split(',').map(Number), step = (targets()[0]?.r || 1) * .6;
    nudge(x * step, y * step);
  };
  /* size and color change what is selected: one mark, several, a whole line, or a letter's own marks */
  function sizedTargets() {
    const all = targets(); if (all.length) return all;
    const l = C.sel && C.sel.letter;
    return l ? list.filter(i => !i.free && i.f === l.f && i.li === l.li && i.k === l.k) : [];
  }
  const sizeOf = it => it.free ? it.r / ((freeOf(it) || {}).r0 || it.r) : it.z || 1;
  function resize(q) {
    const all = sizedTargets(); if (!all.length) return;
    pushHistory();
    const touched = new Set();
    for (const it of all) {
      if (it.free) { const x = freeOf(it); x.r0 = x.r0 || x.r; x.r = +Math.max(x.r0 * .4, Math.min(x.r0 * 3, x.r * q)).toFixed(2); continue; }
      const f = fieldOf(it.f), o = handOf(f, it.key, it.m), v = +Math.max(.4, Math.min(3, (o.z || 1) * q)).toFixed(3);
      if (Math.abs(v - 1) < .02) delete o.z; else o.z = v;
      tidy(f, it.key, it.m); touched.add(f);
    }
    touched.forEach(f => drawField(f));
    changed();
  }
  $('#cvSmall').onclick = () => resize(1 / 1.1);
  $('#cvBig').onclick = () => resize(1.1);
  let sizeAt = 0;
  $('#cvSizeR').oninput = e => {
    const all = sizedTargets(); if (!all.length) return;
    if (Date.now() - sizeAt > 1000) pushHistory();
    sizeAt = Date.now();
    const v = +e.target.value / 100, touched = new Set();
    for (const it of all) {
      if (it.free) { const x = freeOf(it); x.r0 = x.r0 || x.r; x.r = +(x.r0 * v).toFixed(2); continue; }
      const f = fieldOf(it.f), o = handOf(f, it.key, it.m);
      if (Math.abs(v - 1) < .02) delete o.z; else o.z = +v.toFixed(3);
      tidy(f, it.key, it.m); touched.add(f);
    }
    touched.forEach(f => drawField(f)); changed();
  };
  /* the colors that are really in the picture: the ink of each line on this page, the text added on it */
  function pictureColors() {
    const out = [];
    for (const f of S.fields) if (f.page === S.page && f.overlay) for (const g of f.overlay) { if (g.ink) out.push(g.ink); for (const c of Object.values(g.inks || {})) out.push(c); }
    for (const o of objs()) if (o.page === S.page && o.type === 'text') out.push(o.color);
    return out;
  }
  $('#cvColL').onclick = () => {
    const all = sizedTargets(); if (!all.length) return;
    const onLetters = all.every(i => !i.free), first = all[0];
    ColorPick.open({
      title: all.length > 1 ? `צבע ל-${all.length} סימנים` : 'צבע הסימן',
      value: first.color, picture: pictureColors(),
      auto: onLetters ? first.ink : null, custom: all.some(i => i.free || (fieldOf(i.f).hand?.[i.key]?.[i.m]?.c)),
      begin: pushHistory,
      pick(c) {
        const touched = new Set();
        for (const it of sizedTargets()) {
          if (it.free) { if (c) freeOf(it).color = c; continue; }
          const f = fieldOf(it.f), o = handOf(f, it.key, it.m);
          if (c) o.c = c; else delete o.c;
          tidy(f, it.key, it.m); touched.add(f);
        }
        touched.forEach(f => drawField(f));
        changed();
      },
    });
  };
  /* the whole line of what is selected, so one change reaches all its marks */
  $('#cvSelLine').onclick = () => {
    const it = targets().find(i => !i.free), l = C.sel && C.sel.letter, ref = it || l; if (!ref) return;
    const ids = list.filter(i => !i.free && i.f === ref.f && i.li === ref.li).map(i => i.id);
    if (ids.length) { C.sel = { many: ids }; C.arm = null; paint(); tick(); }
  };
  $('#cvDel').onclick = () => { if (C.tool === 'text' && C.obj) { delObj(C.obj); C.tool = 'nik'; paint(); } else removeMarks(targets()); };
  $('#cvDup').onclick = () => { if (C.tool === 'text' && C.obj) { const o = objOf(C.obj); if (o) dupObj(o); return; } const it = selected(); if (!it || !it.free) return; const x = freeOf(it), n = { ...x, id: newId('free'), x: x.x + x.r * 6, y: x.y + x.r * 6 }; pushHistory(); S.free.push(n); C.sel = { mark: n.id }; changed(); };
  $('#cvAuto').onclick = () => {
    const it = selected(); if (!it || it.free) return;
    const f = fieldOf(it.f), o = f.hand && f.hand[it.key] && f.hand[it.key][it.m]; if (!o || !o.d) return;
    pushHistory(); delete o.d; tidy(f, it.key, it.m); drawField(f); changed();
  };
  $('#cvLine').onclick = () => {
    const it = selected(), l = C.sel && C.sel.letter, f = fieldOf(it ? it.f : l.f), li = it ? it.li : l.li;
    if (!f.hand) return;
    pushHistory();
    for (const k of Object.keys(f.hand)) if (k === 's' + li || k.startsWith(li + ':')) delete f.hand[k];
    if (!Object.keys(f.hand).length) f.hand = null;
    drawField(f); changed(); toast('השורה חזרה לניקוד האוטומטי');
  };

  /* word */
  function paintWord() {
    const w = C.word, t = w && fieldOf(w.f)?.tokens[w.i];
    $('#cvWordSay').textContent = t ? `נקרא: ${t.w}` : 'לחצו על מילה בתמונה';
    show('#cvWordF', !!t);
  }
  async function wordAct(fn, done) {
    const w = C.word, v = $('#cvWordIn').value.trim(); if (!w || !v) return;
    const f = fieldOf(w.f), btns = [$('#cvFix'), $('#cvRep')];
    btns.forEach(b => b.disabled = true);
    try { if (await fn(f, w.i, v)) { track('act', { v: fn === fixWord ? 'word_fix' : 'word_replace' }); C.word = null; changed(); toast(done); } }
    catch (e) { console.error(e); toast('הפעולה נכשלה. בדקו את החיבור ונסו שוב'); }
    btns.forEach(b => b.disabled = false);
  }
  $('#cvFix').onclick = () => wordAct(fixWord, 'המילה תוקנה והניקוד עודכן');
  $('#cvRep').onclick = () => wordAct(replaceWord, 'המילה הוחלפה בתמונה');
  $('#cvWordIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#cvFix').click(); } };

  /* text */
  function paintText() {
    const o = C.obj && objOf(C.obj), cover = o && o.type === 'cover', txt = o && o.type === 'text';
    $('#cvTextSay').textContent = cover ? 'כיסוי בצבע הרקע: גררו אותו, ומשכו את הנקודה הלבנה לשינוי גודל' : 'לחצו במקום שבו יופיע הטקסט';
    show('#cvTextSay', !txt);
    show('#cvTextF', !!txt); show('#cvObjAct', !!o); show('#cvTextBack', !o);
    show('#cvObjSize', !!txt); show('#cvBold', !!txt); show('#cvNikL', !!txt);
    if (!o) return;
    $('#cvObjColDot').style.background = hex(o.color);
    if (txt) {
      if (document.activeElement !== $('#cvTextIn')) $('#cvTextIn').value = o.text;
      $('#cvBold').classList.toggle('on', !!o.bold);
      $('#cvNikOn').checked = o.nik !== false;
    }
  }
  const editObj = fn => { const o = objOf(C.obj); if (o) { pushHistory(); fn(o); changed(); } };
  $('#cvTextIn').oninput = e => {
    const o = objOf(C.obj); if (!o) return;
    if (!typed) { pushHistory(); typed = true; }
    o.text = e.target.value; o.voc = ''; vocalize(o); changed();
  };
  $('#cvObjSmall').onclick = () => editObj(o => { o.size = +Math.max(5, o.size / 1.12).toFixed(1); });
  $('#cvObjBig').onclick = () => editObj(o => { o.size = +Math.min(200, o.size * 1.12).toFixed(1); });
  $('#cvBold').onclick = () => editObj(o => { o.bold = !o.bold; });
  $('#cvObjColB').onclick = () => {
    const o = objOf(C.obj); if (!o) return;
    ColorPick.open({
      title: o.type === 'cover' ? 'צבע הכיסוי' : 'צבע הטקסט', value: o.color,
      picture: o.type === 'cover' ? [o.color, ...S.fields.filter(f => f.page === S.page && f.overlay).flatMap(f => f.overlay.map(g => g.bg)).filter(Boolean)] : pictureColors(),
      custom: true, begin: pushHistory,
      pick(c) { const x = objOf(o.id); if (x && c) { x.color = c; changed(); } },
    });
  };
  $('#cvNikOn').onchange = e => editObj(o => { o.nik = e.target.checked; vocalize(o); });

  /* area */
  function paintArea() {
    if (!svg.classList.contains('scan')) $('#cvAreaSay').textContent = C.area ? 'מה לעשות באזור?' : 'גררו מלבן על התמונה';
    show('#cvAreaF', !!C.area);
  }
  $('#cvScan').onclick = async () => {
    const b = C.area, btn = $('#cvScan'); if (!b) return;
    btn.disabled = true; svg.classList.add('scan'); $('#cvAreaSay').textContent = 'סורקים את האזור…';
    try {
      const r = await scanArea(S.page, b);
      svg.classList.remove('scan'); C.area = null; C.tool = 'nik'; changed();
      track('act', { v: 'area_scan' });
      toast(r.fit ? 'האזור נסרק ונוקד' : 'הטקסט זוהה, אבל אין מקום לניקוד. אפשר להוסיף סימנים ביד');
    } catch (e) { console.error(e); svg.classList.remove('scan'); toast(/[א-ת]/.test(e.message || '') ? e.message : 'הסריקה נכשלה. בדקו את החיבור ונסו שוב'); paint(); }
    btn.disabled = false;
  };
  $('#cvPickA').onclick = () => { if (C.area) pickIn(C.area); };
  $('#cvCover').onclick = () => {
    const b = C.area; if (!b) return;
    const o = { id: newId('c'), page: S.page, type: 'cover', rect: b, color: around(b) };
    pushHistory(); objs().push(o); C.area = null; C.tool = 'text'; C.obj = o.id; changed();
    track('act', { v: 'area_cover' });
  };

  document.addEventListener('keydown', e => {
    if (!C.on || /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') || $('#ask').open) return;
    const all = targets(), o = C.obj && objOf(C.obj), step = (all[0]?.r || 1) * (e.shiftKey ? 2.4 : .6);
    const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (go && o) { if (Date.now() - nudged > 800) pushHistory(); nudged = Date.now(); moveObj(o, go[0] * (e.shiftKey ? 6 : 1), go[1] * (e.shiftKey ? 6 : 1)); changed(); }
    else if (go && all.length) nudge(go[0] * step, go[1] * step);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && o) delObj(o.id);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && all.length) removeMarks(all);
    else if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey) && o) dupObj(o);
    else if (e.key === 'Escape') { if (C.arm || C.sel || C.obj || C.word || C.area || C.tool !== 'nik' || C.multi || C.adding) { closeText(); Object.assign(C, { arm: null, sel: null, word: null, area: null, tool: 'nik', multi: false, adding: null, armText: false, panel: null }); paint(); } else leave(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);

  /* ---------- entering and leaving ---------- */
  function enter() {
    Object.assign(C, { on: true, tool: 'nik', sel: null, arm: null, obj: null, word: null, area: null, panel: null, multi: false, adding: null, armText: false }); self.Cv.on = true;
    ws.classList.add('cv-on');
    closePop(); setView('pg');
    if (isPhone()) setSide(''); else ws.classList.add('pv-max');
    svg.classList.remove('hidden'); bar.classList.remove('hidden'); $('#pvHl').classList.add('hidden');
    $('#pvEditT').textContent = 'סיום'; $('#pvEdit').classList.add('primary');
    setPage(S.page);
  }
  function leave(quiet) {
    if (!C.on) return;
    closeText();
    Object.assign(C, { on: false, tool: 'nik', sel: null, arm: null, obj: null, word: null, area: null, panel: null, multi: false, adding: null, armText: false }); self.Cv.on = false;
    $('#cvFloat').classList.add('hidden');
    ws.classList.remove('cv-on', 'pv-max');
    svg.classList.add('hidden'); bar.classList.add('hidden'); svg.innerHTML = '';
    loupe.classList.add('hidden');
    $('#pvEditT').textContent = 'עריכה על התמונה'; $('#pvEdit').classList.remove('primary');
    S.zoom = Math.min(S.zoom || 1, 3); paintZoom();
    if (!quiet) doRender().then(() => setPage(S.page)).catch(() => {});
  }
  $('#pvEdit').onclick = () => { if (C.on) return leave(); track('act', { v: 'editor' }); enter(); };
  addEventListener('resize', () => paint());

  self.Cv = {
    on: false, leave,
    refresh: paint,
    /* two fingers came down: whatever one finger started is called off */
    cancel() { drag?.gs?.forEach(g => g.removeAttribute('transform')); drag?.g?.removeAttribute('transform'); drag = null; band?.el?.remove(); band = null; loupe.classList.add('hidden'); },
    sync() { const ok = available(); $('#pvEdit').classList.toggle('hidden', !ok); if (!ok) leave(true); },
  };
})();
