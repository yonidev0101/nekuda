/* The private usage page: reads /api/stats and draws it. Sources come from the outside world, so
   everything goes in through textContent. */
const $ = s => document.querySelector(s);
const SS = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch {} } };
const nf = new Intl.NumberFormat('he-IL'), N = n => nf.format(Math.round(n || 0));
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const dayName = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateOf = d => dayName.format(new Date(d + 'T12:00:00Z'));
let countries; try { countries = new Intl.DisplayNames(['he'], { type: 'region' }); } catch {}

const KIND = { pdf: 'PDF', image: 'תמונה', docx: 'Word', text: 'טקסט מודבק' };
const WHY = { size: 'קובץ גדול מדי', network: 'בעיית חיבור או שירות', no_text: 'לא נמצא טקסט בעברית', type: 'סוג קובץ לא נתמך', other: 'סיבה אחרת' };
const FMT = { pdf: 'PDF', image: 'תמונה', word: 'Word', copy: 'העתקת טקסט', txt: 'קובץ טקסט', share: 'שיתוף מהטלפון' };
const TOOL = { nik: 'ניקוד', word: 'מילה', text: 'טקסט', area: 'אזור' };
const ACT = { editor: 'פתיחת עריכה על התמונה', word_fix: 'תיקון קריאה של מילה', word_replace: 'החלפת מילה בתמונה', text_add: 'הוספת טקסט', area_scan: 'סריקת אזור', area_cover: 'כיסוי אזור', install_open: 'פתיחת חלון ההתקנה', app_installed: 'התקנת האפליקציה', proc_cancel: 'ביטול באמצע עיבוד', say: 'הקראת מילה', sample: 'דף לדוגמה', share_app: 'שיתוף האפליקציה', shot_go: 'צילום הוכן (חיתוך, סיבוב, דפים)', done_new: 'מסמך חדש אחרי סיום' };
const SIDE = { 'page:plain': 'כניסות להסרת ניקוד', 'rm:start': 'מסמכים להסרת ניקוד', 'rm:ready': 'הסרות שהושלמו', 'rm:dl': 'הורדות בלי ניקוד', 'act:plain_copy': 'העתקה בלי ניקוד (גרסה קודמת)', 'act:plain_download': 'הורדה בלי ניקוד (גרסה קודמת)', 'page:dict': 'כניסות למילון', 'act:dict_add': 'מילים שנוספו למילון' };
const DEV = { desktop: 'מחשב', phone: 'טלפון', tablet: 'טאבלט' };
const OS = { windows: 'Windows', mac: 'Mac', ios: 'iPhone ו-iPad', android: 'Android', chromeos: 'Chromebook', linux: 'Linux', other: 'אחר' };
const NTH = { 1: 'מסמך ראשון', 2: 'מסמך שני', 5: 'מסמך 3 עד 5', 20: 'מסמך 6 עד 20', '20+': 'יותר מ-20 מסמכים' };
const MSB = { 10: 'עד 10 שניות', 30: '10 עד 30 שניות', 60: 'עד דקה', 120: 'עד 2 דקות', '120+': 'יותר מ-2 דקות' };
const PGB = { 1: 'עמוד אחד', 5: '2 עד 5 עמודים', 20: '6 עד 20 עמודים', '20+': 'יותר מ-20 עמודים' };
const ERR = { nakdan: 'שירות הניקוד לא ענה', nakdan_limit: 'נחסם במגבלת הניקוד',ocr_fallback: 'זיהוי הטקסט של Google נכשל', download: 'הורדה נכשלה', worker: 'המנוע לא נטען', promise: 'שגיאת קוד כללית' };

function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(x => x != null));
  return e;
}
const svgEl = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

/* ---------- reading ---------- */
const sumAll = rows => { const t = {}; for (const r of rows) for (const k in r) t[k] = (t[k] || 0) + r[k]; return t; };
const group = (t, prefix) => Object.keys(t).filter(k => k.startsWith(prefix)).map(k => ({ key: k.slice(prefix.length), value: t[k] }));
const named = (t, prefix, names) => group(t, prefix).map(x => ({ label: names[x.key] || x.key, value: x.value })).sort((a, b) => b.value - a.value);
const inOrder = (t, prefix, names) => Object.keys(names).map(k => ({ label: names[k], value: t[prefix + k] || 0 })).filter(x => x.value);
const docsOf = t => group(t, 'ready:').reduce((s, x) => s + x.value, 0);
const dlsOf = t => group(t, 'dl:').reduce((s, x) => s + x.value, 0);
const errsOf = t => group(t, 'err:').reduce((s, x) => s + x.value, 0) + group(t, 'fail:').reduce((s, x) => s + x.value, 0);

/* ---------- pieces ---------- */
function delta(now, before) {
  if (!before) return now ? 'אין תקופה קודמת להשוואה' : '';
  const d = Math.round((now - before) / before * 100);
  return d === 0 ? 'כמו בתקופה הקודמת' : `${d > 0 ? 'עלייה' : 'ירידה'} של ${Math.abs(d)}% מהתקופה הקודמת`;
}
const kpi = (label, value, note) => el('div', { class: 'kpi' }, el('dt', { text: label }), el('dd', { class: 'num', text: value }), el('small', { text: note }));

function bars(rows, { share = true, max = 8 } = {}) {
  if (!rows.length) return el('p', { class: 'none', text: 'עוד אין נתונים בתקופה הזו' });
  const shown = rows.slice(0, max), rest = rows.slice(max).reduce((s, r) => s + r.value, 0);
  if (rest) shown.push({ label: 'אחרים', value: rest });
  const top = Math.max(...shown.map(r => r.value)), total = rows.reduce((s, r) => s + r.value, 0);
  return el('ul', { class: 'bars' }, shown.map(r => el('li', null,
    el('span', { text: r.label }),
    el('span', { class: 'v num' }, N(r.value), share && rows.length > 1 ? el('small', { text: pct(r.value, total) + '%' }) : null),
    el('span', { class: 'track' }, Object.assign(el('span', { class: 'fill' }), { style: `width:${r.value / top * 100}%` })))));
}
const block = (title, body, wide) => el('div', { class: 'block' + (wide ? ' wide' : '') }, el('h3', { text: title }), body);
const part = (title, sub, ...body) => el('section', null, el('h2', { text: title }), sub ? el('p', { class: 'sub', text: sub }) : null, ...body);
const facts = rows => el('dl', { class: 'facts' }, rows.map(([l, v, s]) => el('div', null, el('dt', { text: l }), el('dd', { class: 'num' }, v, s ? el('small', { text: s }) : null))));

function funnel(p) {
  const steps = [['נכנסו לאתר', p.u], ['התחילו מסמך', p.start], ['קיבלו מסמך מנוקד', p.ready], ['הורידו או העתיקו', p.dl]];
  let worst = 0, gap = 0;
  steps.forEach(([, v], i) => { if (i && steps[i - 1][1] - v > gap) { gap = steps[i - 1][1] - v; worst = i; } });
  return el('ul', { class: 'bars funnel' }, steps.map(([label, v], i) => {
    const flagged = i === worst && gap > 0, was = i ? steps[i - 1][1] : 0;
    return el('li', null,
      el('span', { text: label }),
      el('span', { class: 'v num' }, N(v), i ? el('small', { text: pct(v, p.u) + '% מהנכנסים' }) : null),
      el('span', { class: 'track' }, Object.assign(el('span', { class: 'fill' + (flagged ? ' flag' : '') }), { style: `width:${p.u ? v / p.u * 100 : 0}%` })),
      i ? el('em', { class: flagged ? 'flag' : '', text: flagged ? `כאן נופלים הכי הרבה: ${N(was - v)} לא המשיכו` : `${pct(v, was)}% מהשלב הקודם` }) : null);
  }));
}

/* one measure across the days, with a crosshair that follows the pointer or the arrow keys */
function lineChart(box, series, label) {
  const tip = $('#tip');
  const draw = () => {
    box.textContent = '';
    const W = box.clientWidth, H = box.clientHeight, m = { t: 14, r: 40, b: 24, l: 34 };
    if (!W) return;
    const top = Math.max(...series.map(s => s.v), 1);
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000].find(s => top / s <= 4) || 100000;
    const yMax = Math.ceil(top / step) * step;
    const x = i => m.l + (series.length < 2 ? 0 : i * (W - m.l - m.r) / (series.length - 1));
    const y = v => H - m.b - v / yMax * (H - m.t - m.b);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0', 'aria-label': `${label} לפי יום, הטבלה מופיעה מתחת`, direction: 'ltr' });
    for (let v = 0; v <= yMax; v += step) {
      svg.append(svgEl('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
      const t = svgEl('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = N(v); svg.append(t);
    }
    const ticks = series.length > 40 ? 5 : series.length > 10 ? 4 : series.length;
    for (let k = 0; k < ticks; k++) {
      const i = Math.round(k * (series.length - 1) / Math.max(ticks - 1, 1));
      const t = svgEl('text', { x: x(i), y: H - 6, 'text-anchor': k === 0 ? 'start' : k === ticks - 1 ? 'end' : 'middle' }); t.textContent = dateOf(series[i].d); svg.append(t);
    }
    const pts = series.map((s, i) => `${x(i)},${y(s.v)}`);
    svg.append(svgEl('polygon', { points: `${m.l},${y(0)} ${pts.join(' ')} ${x(series.length - 1)},${y(0)}`, fill: 'var(--wash)' }));
    svg.append(svgEl('polyline', { points: pts.join(' '), fill: 'none', stroke: 'var(--bar)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const last = series.length - 1;
    svg.append(svgEl('circle', { cx: x(last), cy: y(series[last].v), r: 4, fill: 'var(--bar)', stroke: 'var(--bg)', 'stroke-width': 2 }));
    const end = svgEl('text', { class: 'end', x: x(last) + 9, y: y(series[last].v) + 4 }); end.textContent = N(series[last].v); svg.append(end);
    const hair = svgEl('line', { class: 'grid', y1: m.t, y2: H - m.b, stroke: 'var(--muted)', visibility: 'hidden' });
    const dot = svgEl('circle', { r: 4, fill: 'var(--bar)', stroke: 'var(--bg)', 'stroke-width': 2, visibility: 'hidden' });
    svg.append(hair, dot);
    let at = last;
    const mark = i => {
      at = Math.max(0, Math.min(last, i));
      const px = x(at), py = y(series[at].v), r = svg.getBoundingClientRect();
      for (const [k, v] of [['x1', px], ['x2', px]]) hair.setAttribute(k, v);
      dot.setAttribute('cx', px); dot.setAttribute('cy', py);
      hair.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('b', { class: 'num', text: N(series[at].v) }), `${label}, ${dateOf(series[at].d)}`);
      tip.classList.remove('hidden');
      const w = tip.offsetWidth;
      tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + px - w / 2)) + 'px';
      tip.style.top = Math.max(8, r.top + py - tip.offsetHeight - 12) + 'px';
    };
    const off = () => { hair.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.classList.add('hidden'); };
    svg.onpointermove = e => { const r = svg.getBoundingClientRect(); mark(Math.round((e.clientX - r.left - m.l) / ((W - m.l - m.r) / Math.max(last, 1)))); };
    svg.onpointerleave = off; svg.onblur = off;
    svg.onfocus = () => mark(at);
    svg.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); mark(at + (e.key === 'ArrowRight' ? 1 : -1)); } };
    box.append(svg);
  };
  draw();
  return draw;
}

function dayTable(rows) {
  const heads = ['יום', 'מבקרים', 'מסמכים', 'הורדות', 'תקלות'];
  return el('details', null, el('summary', { text: 'כל הימים בטבלה' }), el('div', { class: 'scroll' }, el('table', null,
    el('thead', null, el('tr', null, heads.map(h => el('th', { text: h })))),
    el('tbody', null, [...rows].reverse().map(r => el('tr', null, [dateOf(r.d), N(r.u), N(docsOf(r.h)), N(dlsOf(r.h)), N(errsOf(r.h))].map(v => el('td', { class: 'num', text: v }))))))));
}

function kindTable(t) {
  const rows = Object.keys(KIND).filter(k => t['doc:' + k] || t['ready:' + k]);
  if (!rows.length) return el('p', { class: 'none', text: 'עוד אין נתונים בתקופה הזו' });
  return el('div', { class: 'scroll' }, el('table', null,
    el('thead', null, el('tr', null, ['סוג', 'התחילו', 'הצליחו', 'נכשלו', 'הצלחה', 'זמן ממוצע'].map(h => el('th', { text: h })))),
    el('tbody', null, rows.map(k => {
      const st = t['doc:' + k] || 0, ok = t['ready:' + k] || 0, bad = t['fail:' + k] || 0, rate = pct(ok, st);
      const sec = ok ? (t['ms:' + k] || 0) / ok / 1000 : 0;
      return el('tr', null, el('td', { text: KIND[k] }), el('td', { class: 'num', text: N(st) }), el('td', { class: 'num', text: N(ok) }), el('td', { class: 'num', text: N(bad) }),
        el('td', { class: 'num' + (st >= 5 && rate < 90 ? ' flagged' : ''), text: rate + '%' }), el('td', { class: 'num', text: sec ? (sec < 60 ? `${Math.round(sec)} שניות` : `${(sec / 60).toFixed(1)} דקות`) : '' }));
    }))));
}

function hours(t) {
  const v = Array.from({ length: 24 }, (_, h) => t['hr:' + h] || 0), top = Math.max(...v);
  if (!top) return el('p', { class: 'none', text: 'עוד אין נתונים בתקופה הזו' });
  const peak = v.indexOf(top);
  return el('div', null,
    el('div', { class: 'hours', role: 'img', 'aria-label': `הכי הרבה כניסות בשעה ${peak}:00` }, v.map((n, h) => Object.assign(el('span', { class: n ? '' : 'zero', title: `${h}:00, ${N(n)} כניסות` }), { style: `height:${Math.max(n / top * 100, 2)}%` }))),
    el('div', { class: 'hour-axis' }, ['00:00', '06:00', '12:00', '18:00', '23:00'].map(x => el('span', { text: x }))),
    el('p', { class: 'sub', text: `השעה העמוסה ביותר: ${peak}:00` }));
}

/* ---------- the page ---------- */
const MEASURES = [['מבקרים', r => r.u], ['מסמכים', r => docsOf(r.h)], ['הורדות', r => dlsOf(r.h)], ['תקלות', r => errsOf(r.h)]];
let redraw = null;

function paint(j) {
  const main = $('#main'), t = sumAll(j.series.map(r => r.h)), b = sumAll(j.previous), p = j.people, q = j.peopleBefore;
  const docs = docsOf(t), dls = dlsOf(t), ret = t['visit:ret'] || 0, visits = t.visit || 0;
  const words = t.words || 0, dlDocs = (t['fixed:yes'] || 0) + (t['fixed:no'] || 0);

  const lead = !visits && !docs ? 'עוד אין נתונים בתקופה הזו. הם יתחילו להופיע מהכניסה הבאה לאתר.'
    : `ב-${j.span} הימים האחרונים ${N(p.u)} מבקרים נכנסו, ${N(p.ready)} ניקדו מסמך ו-${N(p.dl)} הורידו או העתיקו אותו.`;
  const box = el('div', { class: 'chart' }), tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'מדד' });
  MEASURES.forEach(([name, get], i) => tabs.append(el('button', { text: name, class: i ? '' : 'on', onclick: e => {
    [...tabs.children].forEach(x => x.classList.toggle('on', x === e.currentTarget));
    redraw = lineChart(box, j.series.map(r => ({ d: r.d, v: get(r) })), name);
  } })));

  main.replaceChildren(
    el('h1', { class: 'lead', text: lead }),
    el('dl', { class: 'kpis' },
      kpi('מבקרים', N(p.u), delta(p.u, q.u)),
      kpi('מסמכים שנוקדו', N(docs), delta(docs, docsOf(b))),
      kpi('הורדות', N(dls), delta(dls, dlsOf(b))),
      kpi('כניסות של מי שכבר היה כאן', pct(ret, visits) + '%', `${N(ret)} מתוך ${N(visits)} כניסות`)),
    part('לאורך הזמן', null, tabs, box, dayTable(j.series)),
    part('מהכניסה ועד התוצאה', 'כמה אנשים עברו כל שלב. כאן רואים איפה מאבדים אותם.', funnel(p)),
    part('מסמכים', 'מה מעלים, כמה מצליח וכמה זמן זה לוקח.', kindTable(t),
      el('div', { class: 'cols' },
        block('כמה זמן לקח', bars(inOrder(t, 'msb:', MSB), { max: 9 })),
        block('אורך המסמך', bars(inOrder(t, 'pgb:', PGB), { max: 9 })),
        block('למה נכשל', bars(named(t, 'why:', WHY))),
        block('איך לוקחים את התוצאה', bars(named(t, 'dl:', FMT))))),
    part('איכות הניקוד', 'כמה עבודה נשארת למשתמש אחרי הניקוד האוטומטי.', facts([
      ['מילים שנוקדו', N(words)],
      ['מילים שסומנו לבדיקה', pct(t.review || 0, words) + '%', `${N(t.review)} מילים`],
      ['תיקונים לכל 100 מילים', t.fixw ? (t.fix / t.fixw * 100).toFixed(1) : '0', 'במסמכים שיצאו'],
      ['יצאו בלי שום תיקון', pct(t['fixed:no'] || 0, dlDocs) + '%', `${N(t['fixed:no'])} מתוך ${N(dlDocs)}`],
    ])),
    part('עריכה ושאר הכלים', null, el('div', { class: 'cols' },
      block('כלים בעריכה על התמונה', bars(named(t, 'tool:', TOOL))),
      block('פעולות על התמונה', bars(named(t, 'act:', ACT).filter(x => Object.values(ACT).includes(x.label)), { share: false })),
      block('הכפתורים שלוחצים עליהם הכי הרבה', bars(group(t, 'click:').map(x => ({ label: clickName(x.key), value: x.value })).sort((a, c) => c.value - a.value), { max: 12 }), true),
      block('הסרת ניקוד ומילון', bars(Object.keys(SIDE).filter(k => t[k]).map(k => ({ label: SIDE[k], value: t[k] })), { share: false }), true))),
    part('מי משתמש', null, el('div', { class: 'cols' },
      block('מאיפה הגיעו', bars(named(t, 'src:', { direct: 'כניסה ישירה' }))),
      block('קמפיינים (utm_source)', bars(named(t, 'utm:', {}))),
      block('מכשיר', bars(named(t, 'dev:', DEV))),
      block('מערכת', bars(named(t, 'os:', OS))),
      block('מדינה', bars(group(t, 'cc:').map(x => ({ label: x.key === '??' ? 'לא ידוע' : countries?.of(x.key) || x.key, value: x.value })).sort((a, c) => c.value - a.value))),
      block('כמה מסמכים כבר עשו', bars(inOrder(t, 'nth:', NTH), { max: 9 })),
      block('שעות הכניסה', hours(t), true))),
    part('תקינות המערכת', 'תקלות והשימוש בשירותים החיצוניים.', facts([
      ['זיהוי טקסט ב-Google', N(t['srv:ocr']), `${N(j.ocrMonth)} החודש`],
      ['כשלים ב-Google', N(t['srv:ocr_fail'])],
      ['בקשות ניקוד לדיקטה', N(t['srv:nik'])],
      ['כשלים בדיקטה', N(t['srv:nik_fail'])],
      ['נחסמו במגבלת זיהוי טקסט', N(t['srv:ocr_limit'])],
      ['נחסמו במגבלת ניקוד', N(t['srv:nik_limit'])],
    ]), el('div', { class: 'cols' }, block('תקלות שנרשמו', bars(named(t, 'err:', ERR), { share: false }), true))),
  );
  redraw = lineChart(box, j.series.map(r => ({ d: r.d, v: r.u })), 'מבקרים');
}

/* ---------- visits, told as stories ---------- */
const CLICK = {
  tabwork: 'הוספת ניקוד בסרגל', tabplain: 'הסרת ניקוד בסרגל', tabdict: 'המילון בסרגל', home: 'הלוגו', theme: 'מצב כהה או בהיר', yonidev: 'הקישור ל-YoniDev',
  rsclose: 'סגירת המסמך הפתוח', rsopen: 'חזרה למסמך', 'srcseg.file': 'בחירה: קובץ', 'srcseg.text': 'בחירה: טקסט', txtgo: 'ניקוד הטקסט שהודבק',
  recclear: 'מחיקת המסמכים האחרונים', 'reclist.open': 'פתיחת מסמך אחרון', reclist: 'רשימת המסמכים האחרונים',
  backbtn: 'חזרה למסך הבית', findbtn: 'חיפוש והחלפה', undobtn: 'ביטול פעולה', redobtn: 'ביצוע מחדש', newbtn: 'מסמך חדש',
  dlbtn: 'הורדה', exbtn: 'עוד אפשרויות הורדה', altdl: 'הורדה בפורמט אחר', worddl: 'הורדה כ-Word', copybtn: 'העתקת הטקסט', txtdl: 'הורדת קובץ טקסט',
  fdprev: 'תוצאת החיפוש הקודמת', fdnext: 'תוצאת החיפוש הבאה', fdrept: 'החלפה', fdclose: 'סגירת החיפוש', fdall: 'החלפת הכול',
  'viewseg.pg': 'תצוגת הדף', 'viewseg.text': 'תצוגת הטקסט', stbtn: 'הגדרות המסמך', stclose: 'סגירת ההגדרות', rvclose: 'סגירת הבדיקה', rblist: 'רשימת הבדיקה בטלפון',
  'spellhome.male': 'כתיב מלא במסך הבית', 'spellhome.haser': 'כתיב חסר במסך הבית', pok: 'אישור מילה',
  'vedit.rv': 'לשונית בדיקה', 'vedit.text': 'לשונית טקסט', 'vedit.st': 'לשונית הגדרות', 'vedit.pg': 'לשונית דף',
  nextunsure: 'המילה הבאה לבדיקה', rbnext: 'המילה הבאה לבדיקה', rvdl: 'הורדה מסוף הבדיקה', rvskipgo: 'הוספת ניקוד ידנית', okall: 'סימון הכול כנכון', 'rvlist.row': 'מילה מרשימת הבדיקה',
  'modeseg.generic': 'עיצוב: כל עיצוב', 'modeseg.worksheet': 'עיצוב: דף עבודה', allon: 'לנקד הכול', alloff: 'לא לנקד כלום',
  'spellseg.male': 'כתיב מלא', 'spellseg.haser': 'כתיב חסר', resetall: 'איפוס כל התיקונים',
  word: 'מילה בדף', pprev: 'המילה הקודמת לבדיקה', pnext: 'המילה הבאה לבדיקה', pclose: 'סגירת חלון המילה', pfix: 'עריכת שורה שזוהתה לא נכון', pauto: 'חזרה לניקוד האוטומטי',
  'pop.opt': 'בחירת ניקוד מהאפשרויות', pvowels: 'בחירת תנועה', 'pop.mark': 'דגש או שי"ן', pop: 'חלון המילה',
  'cards': 'פעולות על שורה', 'fmenu.edit': 'עריכת טקסט של שורה', 'fmenu.tog': 'ניקוד או ביטול לשורה', 'fmenu.restore': 'החזרת השורה לאוטומטי',
  'cards.cancel': 'ביטול עריכת שורה', 'cards.done': 'סיום עריכת שורה',
  pvorig: 'הצגת המקור', pvout: 'הצגת התוצאה', pvedit: 'עריכה על התמונה', pvzoomin: 'הגדלה', pvzoomout: 'הקטנה', pvprev: 'העמוד הקודם', pvnext: 'העמוד הבא',
  'cvtools.nik': 'כלי ניקוד', 'cvtools.word': 'כלי מילה', 'cvtools.text': 'כלי טקסט', 'cvtools.area': 'כלי אזור', 'cvpad.nudge': 'הזזת סימן', cvpad: 'הזזת סימן',
  cvsmall: 'הקטנת ניקוד', cvbig: 'הגדלת ניקוד', cvdup: 'שכפול סימן', cvauto: 'סימן למיקום האוטומטי', cvline: 'איפוס השורה', cvdel: 'מחיקת סימן',
  cvfix: 'תיקון קריאה של מילה', cvrep: 'החלפת מילה בתמונה', cvobjsmall: 'הקטנת טקסט', cvobjbig: 'הגדלת טקסט', cvbold: 'מודגש', cvobjdup: 'שכפול טקסט', cvobjdel: 'מחיקת טקסט',
  cvscan: 'סריקה וניקוד של אזור', cvpicka: 'בחירת סימנים באזור', cvcover: 'כיסוי אזור', cvareax: 'ביטול אזור',
  dadd: 'הוספה למילון', dexport: 'ייצוא המילון', dreset: 'איפוס המילון', askok: 'אישור בחלון', ask: 'ביטול בחלון',
};
const SCREEN = { home: 'מסך הבית', home_rm: 'מסך הסרת הניקוד', proc: 'מסך העיבוד', edit: 'סביבת העבודה', dict: 'המילון' };
const UPLOAD = { pdf: 'העלאת PDF', image: 'העלאת תמונה', docx: 'העלאת קובץ Word', text: 'הדבקת טקסט', other: 'העלאת קובץ' };
const GOT = { pdf: 'הורדה כ-PDF', image: 'הורדה כתמונה', word: 'הורדה כ-Word', copy: 'העתקת הטקסט', txt: 'הורדה כקובץ טקסט', share: 'שיתוף מהטלפון' };

const clock = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' });
const longDay = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' });
const mmss = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s} שנ'` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} דק'`; };
const plus = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const clickName = v => CLICK[v] || CLICK[v.split('.')[0]] || v;

/* one visit: who came, what happened in order, and how it ended */
function readVisit(v) {
  const steps = [...v.steps].sort((a, b) => (a.at - b.at) || (a.ts - b.ts));
  const meta = steps.find(s => s.n === 'visit');
  const start = (meta || steps[0]).ts - (meta || steps[0]).at;
  const long = Math.max(0, ...steps.map(s => s.at));
  const has = n => steps.some(s => s.n === n);
  const dl = steps.filter(s => s.n === 'download'), ready = steps.filter(s => s.n === 'doc_ready');
  const trouble = steps.some(s => s.n === 'doc_fail' || s.n === 'err');
  const rm = steps.some(s => s.rm);
  const outcome = trouble && !dl.length ? ['תקלה', 'bad']
    : dl.length ? [rm ? 'הסרה והורדה' : 'ניקוד והורדה', 'good']
    : ready.length ? [rm ? 'הוסר, בלי הורדה' : 'נוקד, בלי הורדה', 'mid']
    : has('doc_start') ? ['התחלה בלי סיום', 'mid']
    : steps.some(s => s.n === 'click' || s.n === 'screen') ? ['סיור בלבד', 'idle'] : ['כניסה בלבד', 'idle'];

  /* the plot in one line */
  const plot = [];
  for (const s of steps) {
    if (s.n === 'doc_ready') plot.push(`${KIND[s.kind] || 'מסמך'}${s.pages > 1 ? ` של ${N(s.pages)} עמודים` : ''}, ${N(s.words)} מילים`);
    if (s.n === 'doc_fail') plot.push(`נכשל: ${WHY[s.why] || 'סיבה לא ידועה'}`);
    if (s.n === 'download') plot.push(GOT[s.fmt] + (s.fixes ? ` אחרי ${N(s.fixes)} תיקונים` : ''));
  }
  const clicks = steps.filter(s => s.n === 'click').length;
  if (!plot.length) plot.push(clicks ? `${N(clicks)} לחיצות, בלי מסמך` : 'בלי לחיצות');

  /* the story, with repeated presses folded into one line */
  const lines = [];
  for (const s of steps) {
    const line = storyLine(s);
    if (!line) continue;
    const prev = lines[lines.length - 1];
    if (prev && prev.text === line.text && line.kind === 'click') { prev.times++; continue; }
    lines.push({ ...line, at: s.at, times: 1 });
  }
  const lastEnd = steps.filter(s => s.n === 'end').pop();
  if (lastEnd && lastEnd === steps[steps.length - 1]) lines.push({ text: 'יציאה מהדף או מעבר ללשונית אחרת', kind: 'end', at: lastEnd.at, times: 1 });
  return { id: v.id, meta, start, long, outcome, plot: plot.join(' · '), lines, trouble, dl: dl.length, ready: ready.length, started: has('doc_start') };
}

function storyLine(s) {
  const rm = s.rm ? ' (הסרת ניקוד)' : '';
  switch (s.n) {
    case 'visit': return { text: 'כניסה לאתר', kind: 'main' };
    case 'screen': return { text: SCREEN[s.v] || s.v, kind: 'screen' };
    case 'doc_start': return { text: (UPLOAD[s.kind] || 'מסמך חדש') + rm, kind: 'main' };
    case 'doc_ready': return { text: `${s.rm ? 'הניקוד הוסר' : 'המסמך נוקד'} אחרי ${mmss(s.ms)}: ${[s.pages > 1 ? `${N(s.pages)} עמודים` : '', `${N(s.words)} מילים`, s.review ? `${N(s.review)} לבדיקה` : '', s.scan ? 'סריקה' : ''].filter(Boolean).join(', ')}`, kind: 'main' };
    case 'doc_fail': return { text: `העיבוד נכשל: ${WHY[s.why] || 'סיבה לא ידועה'}`, kind: 'bad' };
    case 'download': return { text: GOT[s.fmt] + rm + (s.fixes ? `, עם ${N(s.fixes)} תיקונים` : ', בלי תיקונים'), kind: 'good' };
    case 'act': return { text: ACT[s.v] || SIDE['act:' + s.v] || s.v, kind: 'main' };
    case 'err': return { text: `תקלה: ${ERR[s.v] || s.v}`, kind: 'bad' };
    case 'click': return { text: clickName(s.v), kind: 'click' };
    default: return null;   /* tool and page repeat what the click already told */
  }
}

function who(m) {
  if (!m) return 'ביקור שהתחיל לפני העדכון';
  const from = m.utm ? `מקמפיין ${m.utm}` : m.src ? `מ-${m.src.replace(/^(m|l|lm)\./, '')}` : 'כניסה ישירה';
  return [DEV[m.dev] || m.dev, OS[m.os] || m.os, from, m.cc && m.cc !== 'IL' ? countries?.of(m.cc) || m.cc : ''].filter(Boolean).join(' · ');
}

function visitCard(r) {
  const story = el('ol', { class: 'story' }, r.lines.map(l => el('li', { class: l.kind },
    el('span', { class: 'at num', text: '+' + plus(l.at) }),
    el('span', { class: 't' }, l.kind === 'click' ? 'לחיצה על ' : '', l.kind === 'click' ? el('b', { text: l.text }) : l.text, l.times > 1 ? el('small', { text: ` ×${l.times}` }) : null))));
  return el('details', { class: 'visit' + (r.trouble ? ' trouble' : '') },
    el('summary', null,
      el('span', { class: 'when num', text: clock.format(r.start) }),
      el('span', { class: 'what' },
        el('span', { class: 'who' }, who(r.meta), r.meta?.ret ? el('em', { class: 'back', text: 'ביקור חוזר' }) : null),
        el('span', { class: 'plot', text: r.plot })),
      el('span', { class: 'end' }, el('span', { class: 'out ' + r.outcome[1], text: r.outcome[0] }), el('span', { class: 'dur num', text: r.long ? mmss(r.long) : '' }))),
    story);
}

const FILTERS = [['all', 'הכול'], ['did', 'עבדו על מסמך'], ['dl', 'הורידו'], ['bad', 'עם תקלה']];
let visits = [], more = 0, filter = 'all';
try { filter = localStorage.getItem('nekuda.stats.filter') || 'all'; } catch {}

function paintVisits() {
  const all = visits.map(readVisit).sort((a, b) => b.start - a.start);
  const shown = all.filter(r => filter === 'all' || (filter === 'did' && r.started) || (filter === 'dl' && r.dl) || (filter === 'bad' && r.trouble));
  const did = all.filter(r => r.started).length, got = all.filter(r => r.dl).length, bad = all.filter(r => r.trouble).length;
  const lengths = all.map(r => r.long).filter(Boolean).sort((a, b) => a - b), mid = lengths[Math.floor(lengths.length / 2)] || 0;
  const lead = !all.length ? 'עוד אין ביקורים. הם יופיעו כאן מהכניסה הבאה לאתר.'
    : `${N(all.length)} הביקורים האחרונים: ${N(did)} עבדו על מסמך ו-${N(got)} הורידו אותו.`;

  const chips = el('div', { class: 'tabs', role: 'group', 'aria-label': 'סינון' }, FILTERS.map(([k, name]) => el('button', { class: k === filter ? 'on' : '', text: name, onclick: () => {
    filter = k; try { localStorage.setItem('nekuda.stats.filter', k); } catch {} paintVisits();
  } })));

  const days = [];
  for (const r of shown) {
    const k = dayKey.format(r.start);
    if (days[days.length - 1]?.k !== k) days.push({ k, rows: [] });
    days[days.length - 1].rows.push(r);
  }
  const todayK = dayKey.format(Date.now()), yest = dayKey.format(Date.now() - 86400000);
  $('#main').replaceChildren(
    el('h1', { class: 'lead', text: lead }),
    all.length ? el('dl', { class: 'kpis' },
      kpi('ביקורים', N(all.length), 'מהאחרון אחורה'),
      kpi('עבדו על מסמך', pct(did, all.length) + '%', `${N(did)} ביקורים`),
      kpi('הורידו', pct(got, all.length) + '%', `${N(got)} ביקורים`),
      kpi('זמן טיפוסי באתר', mid ? mmss(mid) : '-', bad ? `${N(bad)} ביקורים עם תקלה` : 'בלי תקלות')) : null,
    all.length ? el('section', null, chips,
      days.length ? days.map(d => el('div', { class: 'day' },
        el('h2', { text: d.k === todayK ? 'היום' : d.k === yest ? 'אתמול' : longDay.format(new Date(d.k + 'T12:00:00Z')) }),
        el('div', { class: 'visits' }, d.rows.map(visitCard)))) : el('p', { class: 'none', text: 'אין ביקורים שמתאימים לסינון הזה' }),
      more ? el('button', { class: 'more', text: 'ביקורים קודמים', onclick: e => { e.currentTarget.disabled = true; loadVisits(more); } }) : null) : null);
}

/* ---------- loading ---------- */
const key = () => SS.get('nekuda.stats');
async function ask(url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + key() } });
  if (r.status === 401 || r.status === 429 || r.status === 503) { gate(r.status); return null; }
  if (!r.ok) throw new Error(r.status);
  try { localStorage.setItem('nekuda.notrack', '1'); } catch {}
  $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden');
  return r.json();
}
function failed(e) {
  console.error(e);
  $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#main').replaceChildren(el('p', { class: 'state', text: 'הנתונים לא נטענו. בדקו את החיבור ורעננו את הדף.' }));
}
function setView(v) {
  try { localStorage.setItem('nekuda.stats.view', v); } catch {}
  document.querySelectorAll('.views button').forEach(x => { x.classList.toggle('on', x.dataset.view === v); x.setAttribute('aria-selected', x.dataset.view === v); });
  $('.range').classList.toggle('hidden', v !== 'numbers');
  redraw = null;
  if (v === 'numbers') load(+($('.range .on')?.dataset.days) || 30); else { visits = []; loadVisits(0); }
}
async function loadVisits(before) {
  try {
    const j = await ask('/api/stats?view=visits' + (before ? '&before=' + before : ''));
    if (!j) return;
    visits = visits.concat(j.visits); more = j.more;
    paintVisits();
  } catch (e) { failed(e); }
}
async function load(days) {
  document.querySelectorAll('.range button').forEach(x => x.classList.toggle('on', +x.dataset.days === days));
  try {
    const j = await ask('/api/stats?days=' + days);
    if (j) paint(j);
  } catch (e) { failed(e); }
}
function gate(status) {
  SS.set('nekuda.stats', null);
  $('#app').classList.add('hidden'); $('#gate').classList.remove('hidden');
  $('#gateSay').textContent = status === 401 ? 'הסיסמה לא נכונה' : status === 429 ? 'יותר מדי ניסיונות. נסו שוב בעוד שעה.' : status === 503 ? 'מאגר הנתונים עוד לא מחובר' : '';
  $('#key').focus();
}
let startView = 'visits';
try { startView = localStorage.getItem('nekuda.stats.view') || 'visits'; } catch {}
$('#gate').onsubmit = e => { e.preventDefault(); SS.set('nekuda.stats', $('#key').value); $('#key').value = ''; setView(startView); };
document.querySelector('.range').onclick = e => { const b = e.target.closest('button'); if (b) load(+b.dataset.days); };
document.querySelector('.views').onclick = e => { const b = e.target.closest('button'); if (b) { startView = b.dataset.view; setView(startView); } };
$('#out').onclick = () => gate(0);
addEventListener('resize', () => redraw?.());
if (SS.get('nekuda.stats')) setView(startView); else gate(0);
