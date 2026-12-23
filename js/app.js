/* Nekuda app: Dicta, OCR, the workspace, and the two tools. Loaded by index.html. */
const $ = s => document.querySelector(s);
const NIKUD = /[֑-ׇ]/g;
const strip = s => s.replace(NIKUD, '');
/* removing nikud keeps the maqaf, paseq and sof pasuq, they read as punctuation */
const P_NIKUD = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;
const stripNikud = t => t.replace(/[\uFB1D-\uFB4F]/g, c => c.normalize('NFKD')).replace(P_NIKUD, '');
/* what the open screens do: 'add' puts nikud in, 'remove' takes it out. The home screen
   has its own, so a document can stay open while the other tool is picked */
let HOME_OP = 'add';
const RM = () => S.op === 'remove';
const OUT_SUFFIX = op => op === 'remove' ? '_ללא_ניקוד' : '_מנוקד';
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let S = { op:'add', name:'', kind:'pdf', mode:'auto', fields:[], pages:0, page:0, showOut:false, rendered:false, dirty:true };

function toast(t){ const el=$('#toast'); el.textContent=t; el.classList.add('show'); clearTimeout(el._t); el._t=setTimeout(()=>el.classList.remove('show'),2200); }

/* ---------- engine (web worker) ---------- */
let worker = null, engineDead = false, engineReady = null;
let reqId = 0; const pending = {};
/* an engine that failed to load (a network cut, mostly) is started again by the next thing that needs it */
function startEngine(){
  worker?.terminate(); engineDead = false;
  worker = new Worker('worker.js?v=20');
  worker.onmessage = ({ data }) => {
    const p = pending[data.id]; delete pending[data.id];
    if (!data.ok && /^ENGINE:/.test(data.error)) engineDead = true;
    if (p) data.ok ? p.res(data.result) : p.rej(new Error(data.error));
  };
  worker.onerror = engineError;
  engineReady = call('ping'); engineReady.then(() => $('#engine').classList.add('hidden'), () => {});
  /* the open document goes back into the new engine */
  if (S.fields.length && S.kind === 'pdf' && S.src){ const b = S.src.slice(0); S.rendered = false; call('load', { pdf: b }, [b]).catch(() => {}); }
}
const engineError = e => {
  engineDead = true;
  for (const id of Object.keys(pending)){ pending[id].rej(new Error('ENGINE: ' + (e.message || 'load'))); delete pending[id]; }
  track('err', { v: 'worker' }); const el = $('#engine'); el.textContent = 'המערכת לא נטענה. נסו שוב'; el.classList.remove('hidden'); if (navigator.onLine === false) toast('אין חיבור לאינטרנט'); console.error(e); };
const call = (cmd, args = {}, transfer = []) => new Promise((res, rej) => { if (engineDead) startEngine(); const id = ++reqId; pending[id] = { res, rej }; worker.postMessage({ id, cmd, args }, transfer); });
const engineUp = () => { if (engineDead) startEngine(); return engineReady; };
startEngine();
/* what went wrong, in words a teacher can act on; the engine's own messages are in English */
function sayError(e){
  const m = String(e?.message || e);
  if (/^ENGINE:/.test(m)) return 'המערכת לא נטענה. בדקו את החיבור לאינטרנט ונסו שוב.';
  if (/malloc|memory|out of bounds/i.test(m)) return 'הקובץ גדול מדי לעיבוד בדפדפן הזה. נסו קובץ קטן יותר או מחשב.';
  if (/Failed to fetch|NetworkError|שגיאת שרת/i.test(m)) return 'הניקוד לא הצליח. בדקו את החיבור לאינטרנט ונסו שוב.';
  if (/encrypted|password/i.test(m)) return 'הקובץ נעול בסיסמה. שמרו עותק בלי סיסמה ונסו שוב.';
  if (/FileDataError|EmptyFileError|Failed to open|cannot open|BadZipFile|not a zip|no item named/i.test(m)) return 'לא הצלחנו לפתוח את הקובץ. ייתכן שהוא פגום. נסו לשמור אותו מחדש ולהעלות שוב.';
  const last = m.split('\n').filter(Boolean).pop() || '';
  return /[א-ת]/.test(last) ? last.replace(/^\w*Error:\s*/, '') : 'משהו השתבש. נסו שוב, או נסו קובץ אחר.';
}
/* text files are UTF-8, or the older Hebrew encoding Windows used to save in */
async function readTxt(file){
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1255').decode(b); }
}

/* ---------- dictionary (stored in this browser) ---------- */
const DEFAULT_FIXES = {"מסי":"מֶסִּי","ניימאר":"נֵיימָאר","קיליאן":"קִילְיָאן","אמבפה":"אַמְבָּפֶּה","בבונדי":"בְּבוֹנְדִי","איינשטיין":"אַיְנְשְׁטַיְן","יוסיין":"יוּסֵיין","ג'מייקה":"גָ'מַיְקָה","מג'מייקה":"מִגָ'מַיְקָה","בייג'ינג":"בֵּייגִ'ינְג","פרידה":"פְרִידָה","ביילס":"בַּיילְס","ג'ורדן":"ג'וֹרְדַן","פדרר":"פֶדֶרֶר","סטניסלס":"סְטָנִיסְלָס","ואוורינקה":"וָאוְורִינְקָה","טניסאי":"טֶנִיסַאי","גראנד":"גְרַאנְד","סלאם":"סְלַאם","פסטר":"פַּסְטֶר","פרנק":"פְּרַנְק","מנדלה":"מַנְדֵּלָה","לירדן":"לְיַרְדֵּן"};
function loadFixes(){ try { const v = localStorage.getItem('nekuda.fixes'); return v ? JSON.parse(v) : {...DEFAULT_FIXES}; } catch { return {...DEFAULT_FIXES}; } }
function saveFixes(f){ try { localStorage.setItem('nekuda.fixes', JSON.stringify(f)); } catch {} }
let fixes = loadFixes();

/* ---------- Dicta ---------- */
const isName = m => { try { return (Number(BigInt(m[0]) & 0xFFFBFn)) === 0xA0000; } catch { return false; } };
/* spelling: 'male' keeps the document's letters, 'haser' = Dicta's traditional choice */
const pref = { get(k, d){ try { return localStorage.getItem('nekuda.'+k) ?? d; } catch { return d; } }, set(k, v){ try { localStorage.setItem('nekuda.'+k, v); } catch {} } };
let SPELL = pref.get('spell', 'male');
const normW = w => strip(w).replace(/[׳']/g, "'").replace(/[״"]/g, '"');
/* Dicta sometimes answers in defective spelling (לֶאֱסֹף for "לאסוף"). Put back the
   letters it dropped (ו / י / א), moving holam/kubutz onto the restored vav. */
function restoreLetters(orig, voc){
  const cs = [];
  for (const ch of voc) { if (/[\u0591-\u05C7]/.test(ch) && cs.length) cs[cs.length-1] += ch; else cs.push(ch); }
  const out = []; let j = 0;
  for (const ch of orig){
    if (j < cs.length && cs[j][0] === ch){ out.push(cs[j++]); continue; }
    const prev = out.length ? out[out.length-1] : '';
    if (ch === 'ו' && /[\u05B9\u05B3\u05B8]/.test(prev)){ out[out.length-1] = prev.replace(/[\u05B9\u05B3\u05B8]/, ''); out.push('ו\u05B9'); continue; }
    if (ch === 'ו' && prev.includes('\u05BB')){ out[out.length-1] = prev.replace('\u05BB', ''); out.push('ו\u05BC'); continue; }
    if (ch === 'ו' || ch === 'י' || ch === 'א'){ out.push(ch); continue; }
    return null;
  }
  return j === cs.length ? out.join('') : null;
}
function orderOpts(w, raw){
  if (SPELL !== 'male') return raw.slice(0, 12);
  const k = normW(w), same = raw.filter(o => normW(o) === k), other = raw.filter(o => normW(o) !== k);
  if (!same.length){
    const r = restoreLetters(w.replace(/׳/g, "'"), raw[0]);
    if (r && normW(r) === k) same.push(r);
  }
  return [...same, ...other].slice(0, 12);
}
/* Words Dicta tends to get wrong in worksheets, and is sure about: they are flagged for the
   review with the likely nikud second in the list, and never changed without the person.
   - an instruction that opens a sentence, read as past tense (כָּתְבוּ for כִּתְבוּ)
   - מֶה, which is right only before ה, ח, ע
   - מורה, a man or a woman */
const ORDERS = Object.fromEntries('כִּתְבוּ עֲנוּ סַמְּנוּ הַשְׁלִימוּ הַקִּיפוּ מִתְחוּ פִּתְרוּ בַּחֲרוּ חַבְּרוּ הַעְתִּיקוּ צַיְּרוּ צִבְעוּ גִּזְרוּ הַדְבִּיקוּ מִצְאוּ הַסְבִּירוּ הַתְאִימוּ תָּאֲרוּ סַפְּרוּ מַיְּנוּ שַׁבְּצוּ קִרְאוּ נַסְּחוּ בִּדְקוּ הַקְשִׁיבוּ הַצִּיגוּ הָכִינוּ סַדְּרוּ מִחְקוּ רִשְׁמוּ אִמְרוּ תַּקְּנוּ הַרְכִּיבוּ נַמְּקוּ'.split(' ').map(v => [strip(v), v]));
ORDERS['ציירו'] = 'צַיְּירוּ'; ORDERS['מיינו'] = 'מַיְּינוּ'; ORDERS['תיארו'] = 'תָּאֲרוּ';
const sameSound = (a, b) => { const k = w => joinWord(splitWord(w)).replace(/\u05BC/g, ''); return k(a) === k(b); };
function flagSuspects(tokens){
  let opens = true;   // at the start of a sentence, a line or a numbered question
  tokens.forEach((t, i) => {
    if (t.sep){ if (/[.!?:;\n•]/.test(t.w)) opens = true; return; }
    if (!/[א-ת]/.test(t.w)) return;   // a question's number does not open the sentence
    const first = opens; opens = false;
    if (t.edited || t.fixed) return;
    const order = first && Object.hasOwn(ORDERS, t.w) ? ORDERS[t.w] : null;
    if (order && !sameSound(t.v, order)) t.alt = order;
    else if (t.w === 'מה' && sameSound(t.v, 'מֶה')){
      const nx = tokens.slice(i + 1).find(x => !x.sep);
      if (!nx || !/^[החע]/.test(nx.w)) t.alt = 'מָה';
    }
    else if (/^[ושכלבמה]{0,3}מורה$/.test(t.w)) t.alt = (t.raw.find(o => /ר\u05B8ה$/.test(o) && normW(o) === t.w && o !== t.v)) || '';
    if (t.alt == null) return;
    t.check = true; applyDefault(t);
  });
  return tokens;
}
function applyDefault(tok){
  tok.opts = orderOpts(tok.w, tok.raw);
  const alt = tok.alt && SPELL !== 'male' ? tok.alt.replace(/(י[\u0591-\u05C7]+)י/, '$1') : tok.alt;   // צַיְּירוּ, צַיְּרוּ
  if (alt) tok.opts = [tok.opts[0], alt, ...tok.opts.slice(1).filter(o => !sameNik(o, alt))].filter((o, k) => k !== 1 || !sameNik(o, tok.opts[0]));
  const key = tok.w.replace(/׳/g, "'");
  if (fixes[key]) {
    let fv = fixes[key];
    if (SPELL === 'male' && normW(fv) !== normW(tok.w)) { const r = restoreLetters(key, fv); if (r && normW(r) === normW(tok.w)) fv = r; }
    tok.v = fv; tok.fixed = true; if (!tok.opts.includes(fv)) tok.opts.unshift(fv);
  }
  else { tok.fixed = false; tok.v = tok.opts[0]; }
  tok.v0 = tok.v;
}
function toTokens(data){
  return flagSuspects(data.map(t => {
    const word = String(t.word).replace(/\|/g, '');
    if (t.sep) return { w: word, sep: true, v: word };
    const opts = []; let nameLike = false;
    (t.options || []).forEach((o, k) => {
      let morphs = [];
      if (Array.isArray(o)) { morphs = Array.isArray(o[1]) ? o[1] : []; o = o[0]; }
      o = String(o).replace(/\|/g, '');
      if (k === 0 && morphs.length && isName(morphs[0])) nameLike = true;
      if (!opts.includes(o)) opts.push(o);
    });
    const w = strip(word);
    const tok = { w, sep: false, raw: opts.length ? opts : [w], check: nameLike || !!t.fnotfromwl || /['׳]/.test(w) };
    applyDefault(tok);
    // a word the user typed with nikud keeps exactly that nikud
    if (word !== w && word !== tok.v){ tok.v = word; tok.edited = true; tok.check = false; if (!tok.opts.includes(word)) tok.opts = [word, ...tok.opts]; }
    return tok;
  }));
}
async function dicta(texts){
  let lastErr;
  for (let a = 0; a < 3; a++){
    let r, j;
    try {
      r = await fetch('/api/nakdan', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ texts }) });
      j = await r.json().catch(() => ({}));
    } catch (e) { r = null; lastErr = e; }
    if (r && r.ok) return j.results;
    // over the limit: trying again right away only spends more of it
    if (r && r.status === 429){ track('err', { v: 'nakdan_limit' }); throw new Error(j.error || 'הגעת למגבלת הניקוד, נסה שוב בעוד כמה דקות'); }
    if (r) lastErr = new Error(j.error || 'שגיאת שרת');
    await new Promise(res => setTimeout(res, 1200 * (a + 1)));
  }
  track('err', { v: 'nakdan' });
  throw lastErr;
}
/* long paragraphs (Word, pasted text) go to Dicta in pieces, cut at a space */
function chunkText(t){
  const out = []; let s = 0;
  while (s < t.length){
    let e = Math.min(s + 5000, t.length);
    if (e < t.length){ const k = t.lastIndexOf(' ', e); if (k > s) e = k + 1; }
    out.push(t.slice(s, e)); s = e;
  }
  return out.length ? out : [t];
}
async function dictaAll(texts, onProgress = () => {}){
  const units = []; texts.forEach((t, n) => chunkText(t).forEach(c => units.push({ n, c })));
  const BATCH = 10, PAR = 3; let done = 0, next = 0;
  const batches = []; for (let i = 0; i < units.length; i += BATCH) batches.push(units.slice(i, i + BATCH));
  async function runner(){
    while (next < batches.length){
      const b = batches[next++];
      const res = await dicta(b.map(u => u.c));
      res.forEach((data, i) => { b[i].data = data; });
      done += b.length; onProgress(done, units.length);
    }
  }
  await Promise.all(Array.from({ length: PAR }, runner));
  const out = texts.map(() => []);
  units.forEach(u => out[u.n].push(...u.data));
  return out;
}
async function vocalizeAll(fields, onProgress){
  (await dictaAll(fields.map(f => f.text), onProgress)).forEach((data, i) => { fields[i].tokens = toTokens(data); });
}
function stripTokens(text){
  return (String(text).match(/\s+|[^\s]+/g) || []).flatMap(part => {
    if (/^\s/.test(part)) return [{ w: part, sep: true, v: part }];
    const m = part.match(/^([^\u05D0-\u05EA\uFB1D-\uFB4F]*)(.*?)([^\u05D0-\u05EA\uFB1D-\uFB4F\u0591-\u05C7'׳"״]*)$/);
    const out = [];
    if (m[1]) out.push({ w: m[1], sep: true, v: stripNikud(m[1]) });
    if (m[2]){ const v = stripNikud(m[2]); out.push({ w: strip(m[2]), sep: false, v, v0: v, raw: [v], opts: [v], check: false, fixed: false }); }
    if (m[3]) out.push({ w: m[3], sep: true, v: stripNikud(m[3]) });
    return out;
  });
}
/* the step between reading and the workspace: nikud from Dicta, or the marks taken off */
async function prepareText(fields, onProgress){
  if (!RM()) return vocalizeAll(fields, onProgress);
  fields.forEach((f, i) => { f.tokens = stripTokens(f.text); onProgress(i + 1, fields.length); });
}
/* a picture is written again without its nikud: the page side paints over the marks above
   and below the letters while the line's background lasts; here it stops before the next line */
function roomForMarks(fields){
  const lines = fields.filter(f => f.scanned).flatMap(f => f.lines || []);
  for (const x of lines){
    const [x0, y0, x1, y1] = x.rect;
    let [, top, , bot] = x.erase;
    for (const o of lines){
      if (o === x || o.page !== x.page || o.rect[2] < x0 || o.rect[0] > x1) continue;
      if (o.rect[1] >= y1) bot = Math.min(bot, o.rect[1] - 1);
      else if (o.rect[3] <= y0) top = Math.max(top, o.rect[3] + 1);
    }
    x.erase = [x.erase[0], Math.min(top, y0 - 1), x.erase[2], Math.max(bot, y1 + 1)];
  }
}

/* ---------- OCR for scanned pages (Google Vision via /api/ocr, Tesseract in the browser as fallback) ---------- */
const OCR_CDN = {
  lib: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js',
  worker: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
  core: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2',
  lang: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/heb@1.0.0/4.0.0_best_int',
};
const OCR_DPI = 300;
let ocrWorker = null;
function loadScript(src){ return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('טעינת מנוע זיהוי הטקסט נכשלה')); document.head.appendChild(el); }); }
async function getOcr(){
  if (ocrWorker) return ocrWorker;
  if (!window.Tesseract) await loadScript(OCR_CDN.lib);
  ocrWorker = await Tesseract.createWorker('heb', 1, { workerPath: OCR_CDN.worker, corePath: OCR_CDN.core, langPath: OCR_CDN.lang, gzip: true });
  return ocrWorker;
}
/* grayscale + 1% auto-contrast: measurably better OCR on phone scans */
async function prepImage(buf){
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }));
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data, hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4){ const y = (d[i]*299 + d[i+1]*587 + d[i+2]*114) / 1000 | 0; d[i] = y; hist[y]++; }
  const cut = d.length / 4 * 0.01; let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) < cut) lo++;
  acc = 0; while (hi > 0 && (acc += hist[hi]) < cut) hi--;
  const k = hi > lo ? 255 / (hi - lo) : 1;
  for (let i = 0; i < d.length; i += 4){ const v = Math.max(0, Math.min(255, (d[i] - lo) * k)); d[i] = d[i+1] = d[i+2] = v; }
  g.putImageData(img, 0, 0);
  return c;
}
const OCR_MAX_PX = 3600;   // ~300 DPI on A4; larger pages get a lower DPI instead of a huge image
const VISION_MAX_PX = 2400, VISION_MAX_B64 = 3.8 * 1024 * 1024;   // stay under Vercel's 4.5MB body limit
let visionOff = false;     // set after a failure, so the rest of the file goes straight to Tesseract
let ocrUsed = new Set();   // engines that read this file, shown in the OCR note
let visionLimited = false; // Google's daily limit was reached while reading this file
const pageDpi = (sizes, pno, maxPx) => {
  const [w, h] = (sizes && sizes[pno]) || [595, 842];
  return Math.max(72, Math.min(OCR_DPI, Math.floor(maxPx * 72 / Math.max(w, h))));
};
/* Google Vision via /api/ocr; returns Tesseract-shaped data, or null to fall back */
async function visionOcr(buf){
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }));
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
  let b64 = '';
  for (const q of [0.85, 0.7, 0.55]){
    b64 = c.toDataURL('image/jpeg', q).split(',')[1];
    if (b64.length <= VISION_MAX_B64) break;
  }
  if (b64.length > VISION_MAX_B64) return null;
  const r = await fetch('/api/ocr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: b64 }) });
  if (!r.ok) throw new Error('vision ' + r.status);
  const pages = (await r.json()).pages;
  return { data: visionToData(pages), pages, canvas: c };
}
/* OCR one page: of the open document, or (plain) of the file on the "remove nikud" page */
async function ocrPage(pno, sizes, plain = false){
  let data = null, dpi = 0, vis = null;
  if (!visionOff){
    try {
      dpi = pageDpi(sizes, pno, VISION_MAX_PX);
      vis = await visionOcr(await call('page', { page: pno, dpi, out: false, plain }));
      data = vis && vis.data;
    } catch (e) {
      console.warn("Google Vision failed, using Tesseract:", e);
      if (/vision 429/.test(e.message)){ visionLimited = true; track('err', { v: 'ocr_limit' }); } else track('err', { v: 'ocr_fallback' });
      visionOff = true; data = null;
    }
    if (data) ocrUsed.add("google");
  }
  if (!data){
    dpi = pageDpi(sizes, pno, OCR_MAX_PX);
    const buf = await call('page', { page: pno, dpi, out: false, plain });
    ({ data } = await (await getOcr()).recognize(await prepImage(buf), {}, { blocks: true }));
    ocrUsed.add("local");
  }
  const paras = ocrToParas(data);
  let geo = null;
  if (vis && !plain) try { geo = OverlayNikud.measure(vis.canvas, vis.pages, paras, 72 / dpi); } catch (e) { console.warn('overlay measure failed', e); paras.flat().forEach(s => delete s.ov); }
  return { page: pno, dpi, paras, geo };
}
async function ocrPages(pageNums, onProgress){
  const pages = []; ocrUsed = new Set(); visionLimited = visionOff = false;   // every file gets a fresh try
  const my = runSeq;
  for (let n = 0; n < pageNums.length; n++){
    if (my !== runSeq) throw new Error('cancelled');   // a cancelled document spends no more of the daily limit
    onProgress(n, pageNums.length);
    pages.push(await ocrPage(pageNums[n], S.sizes));
  }
  const fields = await call('prepareScan', { pages: pages.map(({ geo, ...p }) => ({ ...p, marks: RM() })) });
  /* a field keeps the measured letters of its lines, if all of them could be measured */
  for (const f of fields){
    const geo = pages.find(p => p.page === f.page)?.geo;
    const ls = geo ? f.lines.map(x => geo[x.ov]) : [];
    if (geo) f.ovPage = true;
    if (ls.length && ls.every(Boolean)) f.overlay = ls;
  }
  return fields;
}

/* the sample sheet on the home screen has a twin without nikud, for the remove tool */
(function specimen(){
  const sheet = document.querySelector('.specimen .sheet-paper'); if (!sheet) return;
  const twin = sheet.cloneNode(true);
  const walk = n => { if (n.nodeType === 3) n.nodeValue = stripNikud(n.nodeValue); else n.childNodes.forEach(walk); };
  walk(twin); twin.querySelectorAll('mark').forEach(m => m.replaceWith(m.textContent));
  sheet.classList.add('add-only'); twin.classList.add('rm-only'); sheet.after(twin);
})();
/* the nikud sweeps over the headline once, on load */
(function headline(){
  const root = document.documentElement, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => root.classList.add('nikud'), reduce ? 0 : 350);
  setTimeout(() => root.classList.add('swept'), 2400);
})();

/* ---------- theme ---------- */
const isDark = () => getComputedStyle(document.documentElement).colorScheme.includes('dark');
function syncThemeColor(){
  /* the window's own bar takes the color of the screen's top: the dark home, and on the computer every screen's dark bar */
  const v = document.body.dataset.view, hero = v === 'vUpload' || !matchMedia('(max-width:760px)').matches;
  const c = hero ? (isDark() ? '#161618' : '#111111') : isDark() ? '#0b0b0c' : '#f6f6f4';
  document.querySelectorAll('meta[name=theme-color]').forEach(m => m.content = c);
}
document.querySelectorAll('.theme-btn').forEach(b => b.onclick = () => {
  const t = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; pref.set('theme', t); syncThemeColor(); self.Home?.syncDark();
});
syncThemeColor();

/* ---------- confirm dialog ---------- */
function ask(title, body, ok){
  return new Promise(res => {
    const d = $('#ask'); $('#askT').textContent = title; $('#askB').textContent = body; $('#askOk').textContent = ok;
    d.returnValue = ''; d.onclose = () => res(d.returnValue === 'ok'); d.showModal();
  });
}

/* ---------- menus ---------- */
const isPhone = () => matchMedia('(max-width:760px)').matches;
let menuBtn = null;
function closeMenus(){
  document.querySelectorAll('.menu').forEach(m => m.classList.add('hidden'));
  $('#scrim').classList.add('hidden');
  if (menuBtn){ menuBtn.classList.remove('open'); menuBtn = null; }
}
function openMenu(m, btn){
  closeMenus(); closePop();
  m.classList.remove('hidden'); menuBtn = btn; btn.classList.add('open');
  m.classList.toggle('as-sheet', isPhone());
  if (isPhone()){ $('#scrim').classList.remove('hidden'); m.style.left = m.style.top = ''; return; }
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8) + 'px';
  m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
}
$('#scrim').onclick = closeMenus;
document.addEventListener('click', e => { if (menuBtn && !e.target.closest('.menu')) closeMenus(); });

/* ---------- views and routes ---------- */
const VIEWS = ['vUpload','vProc','vEdit','vDict'];
const HASH = { vUpload:'', vEdit:'#doc', vDict:'#dictionary' };
const hashOf = v => v === 'vUpload' && HOME_OP === 'remove' ? '#remove-nikud' : HASH[v];
/* every text with a data-rm twin shows the one of the tool on screen */
function paintOp(op){
  if (document.body.dataset.op === op) return;
  document.body.dataset.op = op;
  const rm = op === 'remove';
  document.querySelectorAll('[data-off]').forEach(el => { if (el.dataset.add == null) el.dataset.add = el.textContent; el.textContent = rm ? el.dataset.off : el.dataset.add; });
  for (const [k, attr] of [['offPh', 'placeholder'], ['offAria', 'aria-label']])
    document.querySelectorAll(`[data-${k === 'offPh' ? 'off-ph' : 'off-aria'}]`).forEach(el => {
      const keep = 'add' + k.slice(3); if (el.dataset[keep] == null) el.dataset[keep] = el.getAttribute(attr) || '';
      el.setAttribute(attr, rm ? el.dataset[k] : el.dataset[keep]);
    });
  /* the headline of the tool that just opened sweeps once */
  const root = document.documentElement;
  if (root.classList.contains('swept') && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    root.classList.remove('nikud', 'swept'); void root.offsetWidth;
    setTimeout(() => root.classList.add('nikud'), 200); setTimeout(() => root.classList.add('swept'), 2200);
  }
}
function show(view, { push = true } = {}){
  for (const v of VIEWS) $('#'+v).classList.toggle('hidden', v !== view);
  document.body.dataset.view = view; syncThemeColor();
  const op = view === 'vProc' || view === 'vEdit' ? S.op : HOME_OP;
  paintOp(op);
  if (view === 'vDict' || (view === 'vUpload' && op === 'remove')) track('page', { v: view === 'vDict' ? 'dict' : 'plain' });
  const screen = { vUpload: op === 'remove' ? 'home_rm' : 'home', vProc: 'proc', vEdit: 'edit', vDict: 'dict' }[view];
  if (screen !== show.was) { show.was = screen; track('screen', { v: screen }); }
  const tab = view === 'vDict' ? 'tabDict' : op === 'remove' ? 'tabPlain' : 'tabWork';
  for (const id of ['tabWork','tabDict','tabPlain']){ $('#'+id).classList.toggle('on', id === tab); if (id === tab) $('#'+id).setAttribute('aria-current', 'page'); else $('#'+id).removeAttribute('aria-current'); }
  closeMenus();
  if (view !== 'vEdit') closePop();
  if (view === 'vUpload') paintResume();
  $('#'+view).scrollTop = 0;
  if (push && view in HASH && location.hash !== hashOf(view)) history.pushState(null, '', hashOf(view) || location.pathname);
}
function route(){
  const h = location.hash;
  const v = h === '#dictionary' ? 'vDict' : h === '#doc' && S.fields.length ? 'vEdit' : 'vUpload';
  if (v === 'vUpload') HOME_OP = h === '#remove-nikud' ? 'remove' : 'add';
  if (v === 'vDict') loadDict();
  show(v, { push: false });
}
addEventListener('popstate', route);
/* each tool opens its own document if one is open, or its home screen */
const openWork = (op = 'add') => { HOME_OP = op; show(S.fields.length && S.op === op ? 'vEdit' : 'vUpload'); };
$('#tabWork').onclick = () => openWork('add');
$('#tabDict').onclick = () => { loadDict(); show('vDict'); };
$('#tabPlain').onclick = () => openWork('remove');
$('#home').onclick = e => { e.preventDefault(); HOME_OP = 'add'; show('vUpload'); };
$('#mHome').onclick = e => { e.preventDefault(); show('vUpload'); };
$('#backBtn').onclick = () => { HOME_OP = S.op; show('vUpload'); };

/* the open document stays open on the home screen, nothing is lost by going back */
function paintResume(){
  const on = !!S.fields.length;
  $('#resume').classList.toggle('hidden', !on);
  paintRecent();
  if (!on) return;
  const left = openWords().length;
  $('#rsName').textContent = S.fileName;
  $('#rsInfo').textContent = RM() ? 'בלי ניקוד' : left ? `${left} מילים לבדיקה` : 'הבדיקה הושלמה';
  $('#resume use').setAttribute('href', RM() ? '#i-eraser' : '#i-nikud');
}

$('#rsOpen').onclick = () => show('vEdit');
async function closeDoc(){ await saveDoc(); S = { ...S, fields: [], id: null }; closePop(); closeFind(); paintResume(); }
$('#rsClose').onclick = async () => {
  await saveDoc();
  if (!S.savedOk && editsCount() && !await ask('לסגור את המסמך?', 'התיקונים שעשיתם יימחקו. כדי לשמור אותם, הורידו קודם את הקובץ.', 'סגירה בלי לשמור')) return;
  closeDoc();
};

/* ---------- upload ---------- */
const drop = $('#drop'), home = $('#vUpload');
['dragenter','dragover'].forEach(e => home.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('over'); home.classList.add('over'); }));
['dragleave','drop'].forEach(e => home.addEventListener(e, ev => { ev.preventDefault(); if (e === 'drop' || !home.contains(ev.relatedTarget)){ drop.classList.remove('over'); home.classList.remove('over'); } }));
home.addEventListener('drop', ev => { if (ev.dataTransfer.files.length) pick([...ev.dataTransfer.files]); });
['dragover','drop'].forEach(e => addEventListener(e, ev => ev.preventDefault()));
$('#file').onchange = e => { if (e.target.files.length) pick([...e.target.files]); e.target.value = ''; };
$('#fileCam').onchange = e => { if (e.target.files.length) pick([...e.target.files], true); e.target.value = ''; };
/* a screenshot on the clipboard is a file like any other */
document.addEventListener('paste', e => {
  const fs = [...(e.clipboardData?.files || [])], v = document.body.dataset.view;
  if (!fs.length){
    const tx = e.clipboardData?.getData('text/plain') || '';
    if (v === 'vUpload' && /[\u05D0-\u05EA]/.test(tx) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')){ e.preventDefault(); self.openText ? openText() : srcTab('text'); $('#txtIn').value = tx; paintTxt(); }
    return;
  }
  if (v === 'vUpload'){ e.preventDefault(); pick(fs); }
});
const mayReplace = async () => { await saveDoc(); return !S.fields.length || S.savedOk || !editsCount() || ask('להחליף את המסמך הפתוח?', 'התיקונים במסמך הפתוח יימחקו. כדי לשמור אותם, הורידו קודם את הקובץ.', 'החלפה'); };
async function pick(files, cam){
  if (!await mayReplace()) return;
  /* pictures on the phone first get the scanner step: crop, turn, more pages */
  if (self.Shot && Shot.wants(files)) return Shot.open(files, cam);
  const isDocx = f => /\.docx$/i.test(f.name), isTxt = f => /\.txt$/i.test(f.name);
  if (files.length === 1 && isTxt(files[0])) return startText(await readTxt(files[0]));
  if (files.some(f => isDocx(f) || isTxt(f))){
    if (files.length > 1){ $('#upErr').textContent = 'קובץ Word או טקסט מעלים אחד בכל פעם'; return; }
    return startDocx(files[0]);
  }
  start(files);
}
/* the home screen takes a file or text */
function srcTab(v){
  document.querySelectorAll('#srcSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#srcFile').classList.toggle('hidden', v !== 'file'); $('#srcText').classList.toggle('hidden', v !== 'text');
  if (v === 'text') $('#txtIn').focus();
}
document.querySelectorAll('#srcSeg button').forEach(b => b.onclick = () => srcTab(b.dataset.v));
function paintTxt(){
  const t = $('#txtIn').value.trim(), n = t ? t.split(/\s+/).length : 0;
  $('#txtCount').textContent = n ? `${n} מילים` : ''; $('#txtGo').disabled = !n;
}
$('#txtIn').oninput = paintTxt;
$('#txtGo').onclick = async () => { if (await mayReplace()) startText($('#txtIn').value); };

function procThumb(f){
  const el = $('#procThumb'), img = $('#procImg');
  if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  if (f){ img.onerror = () => el.classList.add('hidden'); img.src = URL.createObjectURL(f); } else img.removeAttribute('src');
  el.classList.toggle('hidden', !f);
}
function progress(txt, pct, sub = ''){ $('#procTxt').textContent = txt; $('#barFill').style.width = Math.max(pct, 3) + '%'; $('#procPct').textContent = sub; }
function procStep(step){
  const li = [...document.querySelectorAll('#procSteps li')], at = li.findIndex(x => x.dataset.s === step);
  li.forEach((x, i) => { x.classList.toggle('done', i < at); x.classList.toggle('now', i === at); });
  if (step === 'ocr') li[at].classList.remove('hidden');
}

/* the run in progress, for the usage counters: what kind of document, and since when */
let docRun = null;
const opField = () => RM() ? { op: 'rm' } : {};
const docBegin = kind => { docRun = { kind, t: Date.now() }; track('doc_start', { kind, ...opField() }); };
const wordCount = () => S.fields.reduce((n, f) => n + f.tokens.filter(t => !t.sep).length, 0);
function docDone(){
  if (!docRun) return;
  if (!RM()) try {
    const k = new Date().toLocaleDateString('en-CA'), days = JSON.parse(pref.get('days', '{}'));
    days[k] = (days[k] || 0) + wordCount();
    for (const d of Object.keys(days).sort().slice(0, -21)) delete days[d];
    pref.set('days', JSON.stringify(days));
  } catch {}
  track('doc_ready', { kind: docRun.kind, ms: Date.now() - docRun.t, pages: S.pages, scan: !!S.scanned?.length, words: wordCount(), review: S.rvTotal, nth: track.nth(), ...opField() });
  docRun = null;
}
const dlDone = fmt => track('download', { fmt, fixes: editsCount(), words: wordCount(), ...opField() });

/* each run has a number; cancelling moves the number on, so the old run stops at its next step */
let runSeq = 0, runKeep = null;
function cancelRun(){
  runSeq++;
  if (runKeep){ S = runKeep; runKeep = null; }
  docRun = null; track('act', { v: 'proc_cancel' });
  if (S.fields.length && S.kind === 'pdf' && S.src){ const b = S.src.slice(0); call('load', { pdf: b }, [b]); S.rendered = false; scheduleRender(0); }
  show('vUpload');
}
$('#procCancel').onclick = cancelRun;
async function start(input, mode = 'auto', opts = {}){
  $('#upErr').textContent = '';
  const IMG = /\.(jpe?g|png|webp|bmp|tiff?)$/i;
  const files = [...input].sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true }));
  if (files.some(f => !/\.pdf$/i.test(f.name) && !IMG.test(f.name))) { track('doc_fail', { kind: 'other', why: 'type' }); $('#upErr').textContent = 'אפשר להעלות PDF, קובץ Word (docx), תמונה או קובץ טקסט'; return; }
  const keep = { ...S }; S.fields = []; S.op = HOME_OP;
  const my = ++runSeq; runKeep = keep;
  const file = files[0], label = files.length > 1 ? `${file.name} ועוד ${files.length - 1}` : file.name;
  S.name = file.name.replace(/\.[^.]+$/, ''); S.files = files;
  S.isImg = opts.isImg ?? files.every(f => IMG.test(f.name));
  docBegin(S.isImg ? 'image' : 'pdf');
  $('#procName').textContent = label; $('[data-s=ocr]').classList.add('hidden'); procThumb(S.isImg ? file : null); show('vProc');
  try {
    procStep('read'); progress('פותחים את הקובץ', 4); await engineUp();
    progress('קוראים את הקובץ', 8);
    const parts = [];
    for (let n = 0; n < files.length; n++){
      let b = await files[n].arrayBuffer();
      if (IMG.test(files[n].name)) {
        progress(files.length > 1 ? `קוראים תמונה ${n + 1} מתוך ${files.length}` : 'קוראים את התמונה', 8);
        const ext = files[n].name.split('.').pop().toLowerCase().replace('jpeg', 'jpg').replace('tif', 'tiff').replace('tifff', 'tiff');
        b = await call('imageToPdf', { img: b, ext }, [b]);
      }
      parts.push(b);
    }
    const buf = parts.length > 1 ? await call('mergePdfs', { pdfs: parts }, parts) : parts[0];
    const src = buf.slice(0);
    S.imgPx = 0;
    if (S.isImg && files.length === 1) try { const bm = await createImageBitmap(files[0]); S.imgPx = Math.max(bm.width, bm.height); bm.close(); } catch {}
    const res = await call('analyze', { pdf: buf, mode }, [buf]);
    if (my !== runSeq) return;
    S.pages = res.pages; S.mode = res.mode; S.scanned = res.scanned || []; S.sizes = res.sizes || [];
    let fields = res.fields;
    if (S.scanned.length){
      procStep('ocr'); progress('מזהים את הטקסט', 9);
      const ocrFields = await ocrPages(S.scanned, (n, t) => progress('מזהים את הטקסט', 10 + 30 * n / t, t > 1 ? `עמוד ${n + 1} מתוך ${t}` : ''));
      fields = [...fields, ...ocrFields].sort((a, b) => a.page - b.page);
      fields.forEach((f, i) => f.id = i);
    }
    if (!fields.length) throw new Error(S.scanned.length ? 'לא זוהה טקסט בעברית בתמונה. נסו סריקה חדה וישרה יותר.' : 'לא נמצא במסמך טקסט בעברית');
    fixes = loadFixes();
    const base = S.scanned.length ? 42 : 10;
    procStep('nik');
    if (RM()) roomForMarks(fields);
    await prepareText(fields, (d, t) => progress(RM() ? 'מסירים את הניקוד' : 'מוסיפים ניקוד', base + (98 - base) * d / t));
    if (my !== runSeq) return;
    const bareW = w => w.replace(/[^א-ת]/g, '');
    fields.forEach(f => { if (!f.low || !f.low.length) return; const L = new Set(f.low.map(bareW)); f.tokens.forEach(t => { if (!t.sep && L.has(bareW(t.w))){ t.check = true; t.ocr = true; } }); });
    S.kind = 'pdf'; runKeep = null;
    finishDoc(fields, label, src);
    if (visionLimited) notice('היום הגענו למכסת הזיהוי המתקדם, אז הדף נקרא במנוע בסיסי: הניקוד נכתב מחדש במקום על האותיות המקוריות. מחר זה יחזור לעבוד כרגיל.');
  } catch (e) { if (my === runSeq){ runKeep = null; failDoc(e, keep); } }
}
function failDoc(e, keep){
  S = keep;   // the document that was open stays open
  if (S.fields.length && S.kind === 'pdf' && S.src){ const b = S.src.slice(0); call('load', { pdf: b }, [b]); S.rendered = false; scheduleRender(0); }
  show('vUpload');
  const m = String(e.message || e);
  track('doc_fail', { kind: docRun?.kind || 'other', why: /malloc|memory|out of bounds/i.test(m) ? 'size' : /^ENGINE:|Failed to fetch|NetworkError|שגיאת שרת|לא זמין/i.test(m) ? 'network' : /לא זוהה|לא נמצא/.test(m) ? 'no_text' : 'other' });
  docRun = null;
  $('#upErr').textContent = sayError(e);
  console.error(e);
}
/* text and Word have no pages to rebuild: only the text goes through the workspace */
async function startFlat(kind, label, build){
  $('#upErr').textContent = '';
  const keep = { ...S }; S.fields = []; S.op = HOME_OP;
  const my = ++runSeq; runKeep = keep;
  docBegin(kind);
  $('#procName').textContent = label; $('[data-s=ocr]').classList.add('hidden'); procThumb(null); show('vProc');
  try {
    procStep('read'); progress('קוראים את הטקסט', 6);
    const { fields, src, name } = await build();
    if (!fields.length) throw new Error('לא נמצא טקסט בעברית');
    fixes = loadFixes(); procStep('nik');
    await prepareText(fields, (d, t) => progress(RM() ? 'מסירים את הניקוד' : 'מוסיפים ניקוד', 10 + 88 * d / t));
    if (my !== runSeq) return;
    runKeep = null;
    Object.assign(S, { kind, name, mode: 'generic', pages: 1, scanned: [], sizes: [], isImg: false, files: null, page: 0 });
    finishDoc(fields, label, src);
  } catch (e) { if (my === runSeq){ runKeep = null; failDoc(e, keep); } }
}
function startText(text){
  const flat = [], lines = text.replace(/\r\n?/g, '\n').split('\n');
  let blank = false;
  for (const l of lines){
    if (!l.trim()){ blank = true; continue; }
    flat.push({ id: flat.length, card: 't', kind: 'block', page: 0, text: l.trim(), gap: blank ? '\n\n' : '\n' }); blank = false;
  }
  const first = flat[0]?.text || 'טקסט';
  return startFlat('text', first.length > 34 ? first.slice(0, 34) + '…' : first, async () => ({ fields: flat, src: null, name: 'טקסט' }));
}
function startDocx(file){
  return startFlat('docx', file.name, async () => {
    const src = await file.arrayBuffer();
    await engineUp();
    const c = src.slice(0), res = await call('docxFields', { docx: c }, [c]);
    return { src, name: file.name.replace(/\.[^.]+$/, ''), fields: res.map((f, id) => ({ ...f, id, card: 't', kind: 'block', page: 0 })) };
  });
}
function finishDoc(fields, label, src){
  fields.forEach(f => { f.on = true; f.textEdited = false; f.tokens0 = cloneTokens(f.tokens); });
  S.fields = fields; S.fileName = label; S.src = src;
  S.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  S.ovOff = RM(); S.free = []; S.objs = []; S.thumb = ''; S.rvTotal = 0; S.page = fields[0].page; S.rvTotal = openWords().length; S.savedOk = false;
  docDone();
  $('#oName').value = S.name + OUT_SUFFIX(S.op); ['oTitle','oBody','oQ'].forEach(id => $('#'+id).checked = true); $('#oScale').value = 100; $('#oScaleV').textContent = '100%';
  $('#txtIn').value = ''; paintTxt();
  if (src) DB.put('src', new Blob([src]), S.id).catch(() => {});
  enterDoc(); saveDoc();
}
/* shared by a new document and one reopened from the list */
function enterDoc(){
  $('#wsNote').classList.add('hidden');
  H.past = []; H.future = []; syncUndo(); closeFind(); self.Cv?.leave(true);
  $('#fname').textContent = S.fileName; paintFormat();
  S.rendered = false; S.showOut = true; S.dirty = true; S.zoom = 1; setMsg('');
  $('#pvOut').classList.add('on'); $('#pvOrig').classList.remove('on');
  ws.classList.remove('pv-max'); ws.classList.toggle('no-page', S.kind !== 'pdf'); ws.classList.toggle('one-page', S.pages < 2); paintZoom();
  applyModeUI(); renderCards(); setView(S.kind === 'pdf' ? 'pg' : 'text'); setSide(restSide()); show('vEdit'); setPage(S.page); scheduleRender(0);
}

/* ---------- autosave: everything stays in this browser ---------- */
const DB = (() => {
  let p;
  const open = () => p ??= new Promise((res, rej) => {
    const r = indexedDB.open('nekuda', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('src'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); });
  };
  return {
    put: (s, v, k) => tx(s, 'readwrite', o => k === undefined ? o.put(v) : o.put(v, k)),
    get: (s, k) => tx(s, 'readonly', o => o.get(k)),
    all: s => tx(s, 'readonly', o => o.getAll()),
    del: async id => { await tx('docs', 'readwrite', o => o.delete(id)); await tx('src', 'readwrite', o => o.delete(id)); },
  };
})();
const KEEP_DOCS = 8;
let saveT = null;
function touchDoc(){ if (!S.id || !S.fields.length) return; S.savedOk = false; clearTimeout(saveT); saveT = setTimeout(saveDoc, 700); }
async function saveDoc(){
  clearTimeout(saveT);
  if (!S.id || !S.fields.length) return;
  const id = S.id;
  try {
    await DB.put('docs', { id, op: S.op, name: S.name, label: S.fileName, kind: S.kind, isImg: !!S.isImg, mode: S.mode, pages: S.pages, sizes: S.sizes, scanned: S.scanned,
      thumb: S.thumb || '', snippet: S.kind === 'pdf' ? '' : fullText().slice(0, 220),
      ocr: [...ocrUsed], imgPx: S.imgPx || 0, ovOff: !!S.ovOff, free: S.free || [], objs: S.objs || [], rvTotal: S.rvTotal, page: S.page, outName: $('#oName').value, scale: $('#oScale').value, savedAt: Date.now(), left: openWords().length,
      fields: S.fields.map(({ editing, draft, busy, ...f }) => f) });
    if (S.id === id) S.savedOk = true;
    const all = (await DB.all('docs')).sort((a, b) => b.savedAt - a.savedAt);
    for (const d of all.slice(KEEP_DOCS)) await DB.del(d.id);
  } catch (e) { console.warn('autosave failed', e); }
}
addEventListener('pagehide', saveDoc);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveDoc(); });
const WHEN = new Intl.DateTimeFormat('he', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
async function paintRecent(){
  let docs = [];
  try { docs = (await DB.all('docs')).filter(d => d.id !== S.id || !S.fields.length).sort((a, b) => b.savedAt - a.savedAt); } catch {}
  $('#recent').classList.toggle('hidden', !docs.length);
  const KINDS = { text: 'טקסט', docx: 'Word' };
  $('#recList').innerHTML = docs.map(d => `<li class="rec"><button class="rec-o" data-open="${d.id}"><svg class="ic"><use href="${d.op === 'remove' ? '#i-eraser' : '#i-nikud'}"/></svg><span class="rec-t"><b>${esc(d.label)}</b><span>${KINDS[d.kind] || (d.isImg ? 'תמונה' : 'PDF')}${d.op === 'remove' ? ', בלי ניקוד' : ''}, ${WHEN.format(d.savedAt)}</span></span>${d.left ? `<em class="count">${d.left}</em>` : ''}</button><button class="ib" data-rm="${d.id}" aria-label="מחיקת ${esc(d.label)}" title="מחיקה"><svg class="ic"><use href="#i-x"/></svg></button></li>`).join('');
  self.Home?.cards(docs);
  $('#recList').querySelectorAll('[data-open]').forEach(b => b.onclick = () => openSaved(b.dataset.open));
  $('#recList').querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await DB.del(b.dataset.rm); paintRecent(); });
}
$('#recClear').onclick = async () => {
  if (!await ask('למחוק את כל המסמכים האחרונים?', 'הם יימחקו מהדפדפן הזה. אי אפשר לשחזר אותם.', 'מחיקה')) return;
  for (const d of await DB.all('docs')) if (d.id !== S.id || !S.fields.length) await DB.del(d.id);
  paintRecent();
};
async function openSaved(id){
  await saveDoc();
  const keep = { ...S };
  $('#upErr').textContent = '';
  try {
    const r = await DB.get('docs', id);
    if (!r){ paintRecent(); return; }
    const blob = r.kind === 'text' ? null : await DB.get('src', id);
    if (r.kind !== 'text' && !blob) throw new Error('הקובץ של המסמך הזה כבר לא שמור בדפדפן');
    $('#procName').textContent = r.label; $('[data-s=ocr]').classList.add('hidden'); procThumb(null); show('vProc'); procStep('read'); progress('פותחים את המסמך', 40);
    const src = blob ? await blob.arrayBuffer() : null;
    if (r.kind === 'pdf'){ await engineUp(); const b = src.slice(0); await call('load', { pdf: b }, [b]); }
    Object.assign(S, { id, thumb: r.thumb || '', op: r.op || 'add', imgPx: r.imgPx || 0, ovOff: !!r.ovOff, free: r.free || [], objs: r.objs || [], name: r.name, fileName: r.label, kind: r.kind, isImg: r.isImg, mode: r.mode, pages: r.pages, sizes: r.sizes, scanned: r.scanned, src, page: r.page, rvTotal: r.rvTotal, fields: r.fields, savedOk: true,
      files: r.kind === 'pdf' ? [new File([src], r.name + '.pdf')] : null });
    ocrUsed = new Set(r.ocr || []); fixes = loadFixes();
    $('#oName').value = r.outName; $('#oScale').value = r.scale; $('#oScaleV').textContent = r.scale + '%';
    syncKindSwitches(); enterDoc();
  } catch (e) { failDoc(e, keep); }
}

function notice(t){ $('#wsNoteT').textContent = t; $('#wsNote').classList.remove('hidden'); }
$('#wsNoteX').onclick = () => $('#wsNote').classList.add('hidden');

/* ---------- workspace areas ----------
   view: what the surface shows, the page ('pg') or the text ('text'). Text and Word have only the text.
   side: what the side panel shows, the review ('rv') or the settings ('st'). On the phone the side panel
   covers the surface while it is open, and '' means closed. */
const ws = $('#vEdit');
function setView(v){
  if (S.kind !== 'pdf') v = 'text';
  ws.dataset.view = v;
  document.querySelectorAll('#viewSeg button').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  if (v === 'pg' && S.fields.length) setPage(S.page);
}
function setSide(s){
  if (!s && !isPhone()) s = 'rv';
  ws.dataset.side = s;
  $('#stBtn').classList.toggle('on', s === 'st'); $('#stBtn').setAttribute('aria-expanded', s === 'st');
}
/* the review on the desktop, nothing over the document on the phone */
const restSide = () => isPhone() ? '' : 'rv';
document.querySelectorAll('#viewSeg button').forEach(b => b.onclick = () => { closePop(); setView(b.dataset.v); if (isPhone()) setSide(''); });
$('#stBtn').onclick = () => { closePop(); setSide(ws.dataset.side === 'st' ? restSide() : 'st'); };
$('#stClose').onclick = () => setSide(restSide());
$('#rvClose').onclick = () => setSide('');
$('#rbList').onclick = () => { closePop(); setSide('rv'); };
/* crossing between the phone and the desktop layout keeps a side panel where one belongs */
matchMedia('(max-width:760px)').addEventListener('change', () => { closePop(); setSide(ws.dataset.side === 'st' ? 'st' : restSide()); });

const onMode = async v => {
  if (!S.files || v === S.mode) return;
  if (editsCount() && !await ask('להחליף את סוג המסמך?', 'המסמך ינוקד מחדש והתיקונים שעשיתם יימחקו.', 'החלפה')) return;
  const old = S.id;
  await start(S.files, v, { isImg: S.isImg });
  if (S.id !== old) DB.del(old).catch(() => {});
};
document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => onMode(b.dataset.v));

/* ---------- editor ---------- */
const KIND = { title:'כותרת', body:'קטע', q:'שאלה' };
function applyModeUI(){
  const ws_ = S.mode === 'worksheet';
  const scan = S.scanned && S.scanned.length;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.mode));
  $('#modeRow').classList.toggle('hidden', S.kind !== 'pdf' || (!!scan && S.scanned.length === S.pages));
  $('#scaleRow').classList.toggle('hidden', S.kind !== 'pdf');
  $('#ovRow').classList.toggle('hidden', !S.fields.some(f => f.overlay)); $('#oKeep').checked = !S.ovOff;
  $('#ocrNote').classList.toggle('hidden', !scan);
  document.querySelectorAll('.ws-only').forEach(e => e.classList.toggle('hidden', !ws_));
  document.querySelectorAll('.gen-only').forEach(e => e.classList.toggle('hidden', ws_));
}
function fieldText(f){ return f.tokens.map(t => t.v).join(''); }
const cloneTokens = ts => ts.map(t => ({ ...t, opts: t.opts ? [...t.opts] : t.opts }));
const fieldModified = f => f.textEdited || !!f.hand || f.tokens.some(t => t.edited);
/* a line of a picture with no room for nikud stays as it is, so there is nothing in it to check */
const skippedField = f => !S.ovOff && !!f.ovPage && !f.overlay && !f.textEdited;

/* ---------- undo / redo ---------- */
const H = { past: [], future: [] };
const clone = v => v ? JSON.parse(JSON.stringify(v)) : v;
/* a field keeps its identity across undo: an area scan adds and removes whole fields */
const snap = () => { const a = S.fields.map(f => ({ ref: f, on: f.on, textEdited: !!f.textEdited, tokens: cloneTokens(f.tokens), hand: clone(f.hand), overlay: f.overlay, text: f.text, tokens0: f.tokens0 })); a.free = clone(S.free) || []; a.objs = clone(S.objs) || []; return a; };
function pushHistory(){ H.past.push(snap()); if (H.past.length > 150) H.past.shift(); H.future = []; syncUndo(); }
function restoreSnap(st){
  S.fields = st.map(x => { const f = x.ref; f.on = x.on; f.textEdited = x.textEdited; f.tokens = x.tokens; f.hand = x.hand; f.overlay = x.overlay; f.text = x.text; f.tokens0 = x.tokens0; f.editing = false; return f; });
  S.free = st.free || []; S.objs = st.objs || [];
  closePop(); renderCards(); syncKindSwitches(); markDirty(); self.Cv?.refresh();
}
function undo(){ if (!H.past.length) return; H.future.push(snap()); restoreSnap(H.past.pop()); syncUndo(); toast('הפעולה בוטלה'); }
function redo(){ if (!H.future.length) return; H.past.push(snap()); restoreSnap(H.future.pop()); syncUndo(); }
function syncUndo(){ $('#undoBtn').disabled = !H.past.length; $('#redoBtn').disabled = !H.future.length; }
$('#undoBtn').onclick = undo; $('#redoBtn').onclick = redo;
const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') || $('#ask').open;
document.addEventListener('keydown', e => {
  if ($('#vEdit').classList.contains('hidden') || typing()) return;
  if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey){ e.preventDefault(); nextWord(); return; }
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey){ e.preventDefault(); undo(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)){ e.preventDefault(); redo(); }
});

const cardIO = new IntersectionObserver(entries => {
  for (const e of entries){
    if (!e.isIntersecting) continue;
    if (S.page !== +e.target.dataset.page) setPage(+e.target.dataset.page);
  }
}, { rootMargin: '-45% 0px -45% 0px' });

function renderCards(){
  cardIO.disconnect();
  const box = $('#cards'); box.innerHTML = '';
  let card = null, cardId = null, qn = 0;
  for (const f of S.fields){
    if (f.card !== cardId){
      cardId = f.card; qn = 0;
      card = document.createElement('div'); card.className = 'card'; card.dataset.page = f.page;
      const h = document.createElement('button'); h.className = 'pg-head';
      h.textContent = S.mode === 'worksheet' ? `עמוד ${f.page+1}, ${f.card.endsWith('right') ? 'ימין' : 'שמאל'}` : `עמוד ${f.page+1}`;
      h.onclick = () => { closePop(); S.page = f.page; setView('pg'); };
      if (S.kind === 'pdf') card.appendChild(h);
      box.appendChild(card); cardIO.observe(card);
    }
    if (f.kind === 'q') qn++;
    const el = document.createElement('div'); el.className = 'field '+f.kind; el.id = 'f'+f.id;
    card.appendChild(el); drawField(f, el, qn);
  }
  updateStats();
}

function drawField(f, el = $('#f'+f.id), qn){
  qn = qn ?? el.dataset.qn; el.dataset.qn = qn;
  el.classList.toggle('editing', !!f.editing); el.classList.toggle('off', f.on === false); el.classList.toggle('busy', !!f.busy); el.classList.toggle('skip', skippedField(f));
  const label = f.kind === 'q' ? `שאלה ${qn}` : KIND[f.kind] || '';
  const tags = [f.on === false ? `<span class="tag">${RM() ? 'נשארה כמו שהיא' : 'בלי ניקוד'}</span>` : '', f.textEdited ? '<span class="tag">טקסט נערך</span>' : '', f.overflow ? '<span class="tag">הוקטן כדי להיכנס</span>' : '', f.stuck ? `<span class="tag">${RM() ? 'על רקע צבעוני הניקוד נשאר בתמונה' : 'על רקע צבעוני אפשר לנקד, אבל לא לשנות אותיות'}</span>` : '', skippedField(f) ? '<span class="tag">בלי ניקוד בתמונה</span>' : ''].join('');
  el.innerHTML = `<div class="f-main">${label || tags || f.busy ? `<div class="f-lbl">${label}${tags}</div>` : ''}</div><button class="f-more" aria-label="פעולות על השורה" title="פעולות על השורה"><svg class="ic"><use href="#i-more"/></svg></button>`;
  const main = el.firstChild;
  const txt = document.createElement('div'); txt.className = 'txt';
  if (f.editing){
    const ta = document.createElement('textarea');
    ta.value = f.draft ?? fieldText(f); ta.rows = 1;
    const fit = () => { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 4) + 'px'; };
    ta.oninput = () => { f.draft = ta.value; fit(); };
    requestAnimationFrame(fit);
    ta.onkeydown = e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); finishEdit(f); }
      if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); cancelEdit(f); }
    };
    txt.appendChild(ta);
    const row = document.createElement('div'); row.className = 'edit-row';
    row.innerHTML = RM() ? `<p>הטקסט יישמר בלי ניקוד.</p><button class="btn sm ghost" data-a="cancel">ביטול</button><button class="btn sm primary" data-a="done">סיום</button>`
      : `<p>מילים חדשות ינוקדו אוטומטית, ומילים שלא שיניתם ישמרו את הניקוד שלהן.</p><button class="btn sm ghost" data-a="cancel">ביטול</button><button class="btn sm primary" data-a="done">סיום וניקוד</button>`;
    txt.appendChild(row);
    row.querySelector('[data-a=cancel]').onclick = () => cancelEdit(f);
    row.querySelector('[data-a=done]').onclick = () => finishEdit(f);
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
  } else {
    f.tokens.forEach((t, i) => {
      if (t.sep){ txt.appendChild(document.createTextNode(t.v)); return; }
      const sp = document.createElement('span'); sp.className = 'w'; sp.textContent = t.rep ?? t.v; sp.dataset.i = i;
      if (t.edited) sp.classList.add('edited'); else if (t.fixed) sp.classList.add('dict'); else if (t.check && !skippedField(f)) sp.classList.add('unsure');
      sp.onclick = ev => { ev.stopPropagation(); closeMenus(); openPop(f, i, sp); };
      txt.appendChild(sp);
    });
  }
  main.appendChild(txt);
  el.onmouseenter = () => { if (!P) paintHl(f); };
  el.onmouseleave = () => { if (!P) paintHl(null); };
  el.querySelector('.f-more').onclick = e => { e.stopPropagation(); fieldMenu(f, e.currentTarget); };
}
function fieldMenu(f, btn){
  const m = $('#fMenu'), on = f.on !== false;
  m.innerHTML = `<button data-m="edit"><svg class="ic"><use href="#i-edit"/></svg>עריכת טקסט</button>
    <button data-m="tog"><svg class="ic"><use href="#i-off"/></svg>${RM() ? (on ? 'להשאיר את השורה כמו שהיא' : 'להסיר את הניקוד מהשורה') : on ? 'בלי ניקוד בשורה הזו' : 'לנקד את השורה הזו'}</button>
    ${fieldModified(f) ? `<button data-m="restore"><svg class="ic"><use href="#i-restore"/></svg>${RM() ? 'החזרה לטקסט בלי ניקוד' : 'החזרה לניקוד האוטומטי'}</button>` : ''}`;
  m.querySelector('[data-m=edit]').onclick = () => { closeMenus(); closePop(); f.editing = true; f.draft = fieldText(f); drawField(f); updateStats(); };
  m.querySelector('[data-m=tog]').onclick = () => { closeMenus(); pushHistory(); f.on = !on; drawField(f); updateStats(); markDirty(); syncKindSwitches(); };
  const rs = m.querySelector('[data-m=restore]');
  if (rs) rs.onclick = () => { closeMenus(); pushHistory(); f.tokens = cloneTokens(f.tokens0); f.textEdited = false; f.hand = null; self.Cv?.refresh(); drawField(f); updateStats(); markDirty(); toast('השורה שוחזרה'); };
  openMenu(m, btn);
}
function cancelEdit(f){ f.editing = false; f.draft = null; drawField(f); updateStats(); }
async function finishEdit(f){
  const draft = (f.draft ?? '').replace(/\s+/g, ' ').trim();
  if (!draft || draft === fieldText(f).replace(/\s+/g, ' ').trim()){ cancelEdit(f); return; }
  f.busy = true; drawField(f);
  try {
    const tokens = RM() ? stripTokens(draft) : toTokens((await dictaAll([draft]))[0]);
    pushHistory();
    f.tokens = tokens;
    f.textEdited = normW(draft).replace(/\s+/g, ' ') !== normW(f.text).replace(/\s+/g, ' ');
    f.editing = false; f.draft = null;
    markDirty();
  } catch (e){ toast('הניקוד נכשל. בדקו את החיבור ונסו שוב'); }
  f.busy = false; drawField(f); updateStats();
}

/* ---------- review queue ---------- */
const isOpen = t => !t.sep && !t.edited && !t.fixed && t.check;
function openWords(){
  const a = [];
  S.fields.forEach((f, n) => { if (f.on === false || f.editing || skippedField(f)) return; f.tokens.forEach((t, i) => { if (isOpen(t)) a.push({ f, i, n, t }); }); });
  return a;
}
function updateStats(){
  const open = openWords(), left = open.length;
  S.rvTotal = Math.max(S.rvTotal || 0, left);
  const total = S.rvTotal, done = total - left;
  $('#rvLeft').textContent = left; $('#rvLeftLbl').textContent = left === 1 ? 'מילה לבדיקה' : 'מילים לבדיקה';
  const dots = $('#rvDots'); dots.classList.toggle('bar', total > 48);
  dots.innerHTML = !total ? '' : total > 48 ? `<i style="width:${done / total * 100}%"></i>` : Array.from({ length: total }, (_, k) => `<i class="${k < done ? 'd' : ''}"></i>`).join('');
  $('#nextUnsure').firstChild.textContent = done || P ? 'המילה הבאה' : 'התחלת הבדיקה';
  $('.rv-head').classList.toggle('hidden', !left);
  $('#okAll').classList.toggle('hidden', !left);
  const skip = S.fields.filter(f => f.on !== false && skippedField(f)).length;
  $('#rvSkip').classList.toggle('hidden', !skip);
  $('#rvSkipT').textContent = skip === 1 ? 'שורה אחת בלי ניקוד בתמונה' : `${skip} שורות בלי ניקוד בתמונה`;
  $('#rvFoot').classList.toggle('hidden', !left && !skip);
  $('#rvList').classList.toggle('hidden', !left);
  $('#rvEmpty').classList.toggle('hidden', !!left);
  $('#rvEmptyT').textContent = RM() ? 'הניקוד הוסר' : total ? 'המילים שסומנו נבדקו' : 'לא סומנו מילים לבדיקה';
  $('#rvEmptyS').textContent = (RM() ? 'אפשר להוריד.' : 'הניקוד אוטומטי ועלול לטעות, אז כדאי לקרוא את הדף לפני שמחלקים אותו.') + (S.kind === 'pdf' ? ' לשינוי מילה, לחצו עליה בדף.' : ' לשינוי מילה, לחצו עליה בטקסט.');
  const groups = new Map();
  for (const o of open){ const g = groups.get(o.t.w); if (g) g.n++; else groups.set(o.t.w, { ...o, n: 1 }); }
  const rows = [...groups.values()].slice(0, 300);
  $('#rvList').innerHTML = rows.map((g, k) => `<li class="rv-row"><button class="rv-w" data-g="${k}"><b>${esc(g.t.v)}</b><span>${[S.pages > 1 ? `עמוד ${g.f.page + 1}` : '', g.n > 1 ? `${g.n} הופעות` : '', g.t.ocr ? 'זיהוי לא בטוח' : ''].filter(Boolean).join(', ')}</span></button><button class="ib rv-ok" data-ok="${k}" aria-label="הניקוד נכון" title="הניקוד נכון"><svg class="ic"><use href="#i-check"/></svg></button></li>`).join('');
  $('#rvList').querySelectorAll('[data-g]').forEach(b => b.onclick = e => { e.stopPropagation(); const g = rows[+b.dataset.g]; gotoWord(g.f, g.i); });
  $('#rvList').querySelectorAll('[data-ok]').forEach(b => b.onclick = e => { e.stopPropagation(); acceptWord(rows[+b.dataset.ok].t.w); });
  $('#rvBar').classList.toggle('show', S.fields.length > 0);
  $('#rbLeft').textContent = RM() ? 'הניקוד הוסר' : left ? `${left} ${left === 1 ? 'מילה' : 'מילים'} לבדיקה` : total ? 'המילים שסומנו נבדקו' : 'לא סומנו מילים';
  $('#rbFill').style.width = (total ? done / total * 100 : 100) + '%';
  $('#rbNext').textContent = !left ? 'סיום' : done || P ? 'המילה הבאה' : 'התחלת הבדיקה';
  paintFlags();
  if (F.q) findRun(true);
  touchDoc();
}
function acceptWord(word){
  pushHistory();
  const touched = new Set();
  openWords().forEach(o => { if (o.t.w === word){ o.t.check = false; touched.add(o.f); } });
  touched.forEach(f => drawField(f)); updateStats();
}
$('#okAll').onclick = e => {
  e.stopPropagation();
  const open = openWords(); if (!open.length) return;
  pushHistory(); closePop();
  const touched = new Set(open.map(o => o.f));
  open.forEach(o => { o.t.check = false; });
  touched.forEach(f => drawField(f)); updateStats();
  toast(`אושרו ${open.length} מילים`);
};
/* the word opens where the person is looking: on the page, or in the text */
function gotoWord(f, i){
  if (isPhone() && ws.dataset.side) setSide('');
  const sp = $(`#f${f.id} [data-i="${i}"]`); if (!sp) return;
  if (ws.dataset.view === 'text' && !isPhone()) sp.scrollIntoView({ block: 'center', behavior: 'smooth' });
  openPop(f, i, sp);
}
/* the next flagged word after the current one, in reading order */
function stepWord(dir, from){
  const all = openWords(); if (!all.length) return null;
  const key = o => o.n * 1e5 + o.i, at = from ? from.n * 1e5 + from.i : -1;
  if (dir > 0) return all.find(o => key(o) > at) || all[0];
  return [...all].reverse().find(o => key(o) < at) || all[all.length - 1];
}
function nextWord(dir = 1){
  const o = stepWord(dir, P ? { n: S.fields.indexOf(P.f), i: P.i } : null);
  if (!o){ toast('אין מילים לבדיקה'); return; }
  closePop(); gotoWord(o.f, o.i);
}
$('#nextUnsure').onclick = e => { e.stopPropagation(); nextWord(); };
$('#rbNext').onclick = e => { e.stopPropagation(); if (openWords().length) nextWord(); else self.Done?.open(); };
$('#rvDl').onclick = () => $('#dlBtn').click();
$('#rvSkipGo').onclick = () => $('#pvEdit').click();

/* ---------- find and replace: search by the letters, with or without nikud ---------- */
const F = { q: '', hits: [], at: -1 };
function findRun(keep){
  F.q = strip($('#fdQ').value.trim()); F.hits = [];
  if (F.q) S.fields.forEach(f => { if (!f.editing) f.tokens.forEach((t, i) => { if (!t.sep && t.w.includes(F.q)) F.hits.push({ f, i }); }); });
  if (!keep || F.at >= F.hits.length) F.at = F.hits.length ? 0 : -1;
  paintHits();
}
function paintHits(){
  document.querySelectorAll('.w.hit').forEach(x => x.classList.remove('hit', 'cur'));
  F.hits.forEach((h, k) => { const sp = $(`#f${h.f.id} [data-i="${h.i}"]`); if (sp){ sp.classList.add('hit'); sp.classList.toggle('cur', k === F.at); } });
  $('#fdN').textContent = !F.q ? '' : F.hits.length ? `${F.at + 1} מתוך ${F.hits.length}` : 'לא נמצא';
}
function findGo(d){
  const n = F.hits.length; if (!n) return;
  F.at = (F.at + d + n) % n; paintHits();
  $('.w.hit.cur')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function openFind(){
  closePop(); setView('text'); if (isPhone()) setSide('');
  $('#find').classList.remove('hidden'); $('#fdQ').focus(); $('#fdQ').select(); findRun(true);
}
function closeFind(){ $('#find').classList.add('hidden'); $('#fdRep').classList.add('hidden'); $('#fdQ').value = ''; $('#fdR').value = ''; F.q = ''; F.hits = []; F.at = -1; paintHits(); }
$('#findBtn').onclick = () => $('#find').classList.contains('hidden') ? openFind() : closeFind();
$('#fdClose').onclick = closeFind;
$('#fdPrev').onclick = () => findGo(-1); $('#fdNext').onclick = () => findGo(1);
$('#fdQ').oninput = () => findRun();
$('#fdQ').onfocus = () => closePop();
$('#fdQ').onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); findGo(e.shiftKey ? -1 : 1); } if (e.key === 'Escape'){ e.stopPropagation(); closeFind(); } };
$('#fdR').onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); $('#fdAll').click(); } if (e.key === 'Escape'){ e.stopPropagation(); closeFind(); } };
$('#fdRepT').onclick = () => { $('#fdRep').classList.toggle('hidden'); if (!$('#fdRep').classList.contains('hidden')) $('#fdR').focus(); };
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !$('#vEdit').classList.contains('hidden')){ e.preventDefault(); openFind(); }
});
/* the new words go back to Dicta in context, the rest of each line keeps its nikud */
$('#fdAll').onclick = async () => {
  const to = $('#fdR').value.trim(), n = F.hits.length, btn = $('#fdAll');
  if (!n || !to) return;
  const targets = [...new Set(F.hits.map(h => h.f))];
  const drafts = targets.map(f => f.tokens.map(t => !t.sep && t.w.includes(F.q) ? t.w.replaceAll(F.q, to) : t.v).join(''));
  btn.disabled = true;
  try {
    const res = await dictaAll(drafts);
    pushHistory();
    targets.forEach((f, k) => { f.tokens = toTokens(res[k]); f.textEdited = normW(drafts[k]).replace(/\s+/g, ' ') !== normW(f.text).replace(/\s+/g, ' '); drawField(f); });
    updateStats(); markDirty(); toast(`הוחלפו ${n} מופעים`);
  } catch (e){ toast('ההחלפה נכשלה. בדקו את החיבור ונסו שוב'); }
  btn.disabled = false;
};

/* ---------- word editor ---------- */
const pop = $('#pop');
/* on the phone the word sheet follows the finger down and closes */
{
  let y0 = null, dy = 0;
  pop.addEventListener('touchstart', e => { y0 = e.target.closest('.pop-head') ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  pop.addEventListener('touchmove', e => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); pop.style.transform = `translateY(${dy}px)`; }, { passive: true });
  pop.addEventListener('touchend', () => { if (y0 === null) return; y0 = null; pop.style.transform = ''; if (dy > 70) closePop(); });
}
const VOWELS = [['ָ','קמץ'],['ַ','פתח'],['ֶ','סגול'],['ֵ','צירה'],['ִ','חיריק'],['ֹ','חולם'],['ֻ','קובוץ'],['ְ','שווא'],['ֲ','חטף פתח'],['ֱ','חטף סגול'],['ֳ','חטף קמץ']];
const VSET = new Set(VOWELS.map(v => v[0]));
const DAGESH = 'ּ', SHIN = 'ׁ', SIN = 'ׂ';
const isLetter = c => /[א-ת]/.test(c);
function splitWord(w){ const cs = []; for (const ch of w){ if (/[֑-ׇ]/.test(ch) && cs.length) cs[cs.length-1].m.push(ch); else cs.push({ b: ch, m: [] }); } return cs; }
/* two spellings of the same nikud can order the marks differently; this is the one way to compare them */
const sameNik = (a, b) => joinWord(splitWord(a)) === joinWord(splitWord(b));
function joinWord(cs){
  const rank = m => m === SHIN || m === SIN ? 0 : m === DAGESH ? 1 : VSET.has(m) ? 2 : 3;
  return cs.map(c => c.b + [...c.m].sort((a, b) => rank(a) - rank(b)).join('')).join('');
}
let P = null;   // word editor state
/* the word editor, Nakdan style: the alternatives first, a click on one applies it.
   Fixing letter by letter waits behind one line, and stays open once someone opens it. */
const fineOpen = () => pref.get('fine', '0') === '1';
const VOWEL_TILES = () => VOWELS.map(([m, n]) => `<button data-v="${m}" title="${n}"><span>ב${m}</span><small>${n}</small></button>`).join('')
  + '<button data-v="" title="ללא ניקוד"><span>ב</span><small>ללא</small></button>';
function openPop(f, i, span){
  closePop();
  span.classList.add('sel');
  const t = f.tokens[i];
  const count = S.fields.reduce((n, x) => n + x.tokens.filter(y => !y.sep && y.w === t.w).length, 0);
  P = { f, i, t, span, cs: splitWord(t.v), sel: 0, count, flagged: isOpen(t) };
  P.sel = Math.max(0, P.cs.findIndex(c => isLetter(c.b)));
  const left = openWords().length;
  pop.innerHTML = `
    <i class="grip" aria-hidden="true"></i>
    <div class="pop-head">
      <button class="ib" id="pPrev" aria-label="המילה הקודמת לבדיקה" title="המילה הקודמת לבדיקה" ${left ? '' : 'disabled'}><svg class="ic"><use href="#i-prev"/></svg></button>
      <span>${left ? `${left} ${left === 1 ? 'מילה' : 'מילים'} לבדיקה` : 'עריכת מילה'}</span>
      <button class="ib" id="pNext" aria-label="המילה הבאה לבדיקה" title="המילה הבאה לבדיקה (N)" ${left ? '' : 'disabled'}><svg class="ic"><use href="#i-next"/></svg></button>
      <button class="ib" id="pClose" aria-label="סגירה" title="סגירה (Esc)"><svg class="ic"><use href="#i-x"/></svg></button>
    </div>
    <div class="pop-body">
      <div class="ph"><b id="pWord"></b>${canSay ? '<button class="ib say" id="pSay" aria-label="הקראת המילה" title="הקראת המילה"><svg class="ic"><use href="#i-sound"/></svg></button>' : ''}<span>במקור: ${esc(t.w)}</span></div>
      <div class="opt-list" role="listbox" aria-label="חלופות ניקוד">${t.opts.map((o, k) => `<button role="option" data-k="${k}"><i>${k < 9 ? k + 1 : ''}</i><span>${esc(o)}</span></button>`).join('')}</div>
      <details class="fine" id="pFine" ${fineOpen() ? 'open' : ''}><summary>תיקון לפי אות</summary>
        <div class="tiles" id="pTiles"></div>
        <div class="vowels" id="pVowels">${VOWEL_TILES()}</div>
        <div class="marks" id="pMarks">
          <button data-mk="${DAGESH}" title="דגש"><span>ב${DAGESH}</span><small>דגש</small></button>
          <button data-mk="${SHIN}" class="shin" title="שי״ן ימנית"><span>ש${SHIN}</span><small>שי״ן</small></button>
          <button data-mk="${SIN}" class="shin" title="שי״ן שמאלית"><span>ש${SIN}</span><small>שׂי״ן</small></button>
        </div>
        <div class="quick">
          <button class="btn sm" id="pAuto">ניקוד אוטומטי</button>
          <button class="btn sm" id="pBare">בלי ניקוד</button>
        </div>
        <label class="raw"><span>הקלדה ידנית</span><input type="text" id="pIn" dir="rtl" autocomplete="off"></label>
        ${f.scanned ? '<button class="linkish" id="pFix">הטקסט זוהה לא נכון? עריכת השורה</button>' : ''}
      </details>
      <div class="pop-opts">
        ${count > 1 ? `<label class="chk"><input type="checkbox" id="pAll" checked>בכל ${count} ההופעות במסמך</label>` : ''}
        <label class="chk"><input type="checkbox" id="pSave">לשמור במילון לכל המסמכים</label>
      </div>
    </div>
    <div class="pop-foot">
      <p class="keys" id="pKeys"></p>
      <button class="btn primary" id="pOk"><span id="pOkT"></span><span class="kbd inv">Enter</span></button>
    </div>`;
  pop.classList.remove('hidden'); ws.classList.add('has-pop');
  pop.focus({ preventScroll: true });   // Enter must confirm the word, not re-press the button that opened it
  pop.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    P.cs = splitWord(t.opts[+b.dataset.k]);
    /* while fixing letter by letter an alternative is a starting point; otherwise it is the answer */
    if ($('#pFine').open) paintPop(); else commitPop();
  });
  pop.querySelectorAll('[data-v]').forEach(b => b.onclick = () => setVowel(b.dataset.v));
  pop.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => toggleMark(b.dataset.mk));
  $('#pFine').ontoggle = e => { pref.set('fine', e.target.open ? '1' : '0'); paintKeys(); placePop(); };
  $('#pIn').oninput = e => { P.cs = splitWord(e.target.value.trim()); P.sel = Math.min(P.sel, P.cs.length - 1); paintPop(false); };
  $('#pAuto').onclick = () => { P.cs = splitWord(t.v0); paintPop(); };
  $('#pBare').onclick = () => { P.cs = splitWord(t.w); paintPop(); };
  if ($('#pFix')) $('#pFix').onclick = () => {
    closePop(); setView('text'); if (isPhone()) setSide('');
    f.editing = true; f.draft = fieldText(f); drawField(f); updateStats();
    $('#f' + f.id)?.scrollIntoView({ block: 'center' });
  };
  if ($('#pSay')) $('#pSay').onclick = () => sayWord(joinWord(P.cs));
  $('#pPrev').onclick = () => nextWord(-1);
  $('#pNext').onclick = () => nextWord(1);
  $('#pClose').onclick = () => closePop();
  $('#pOk').onclick = () => commitPop();
  if (S.page !== f.page) setPage(f.page);
  paintHl(f, i);
  paintKeys(); paintPop();
  $('#rbNext').textContent = 'המילה הבאה';
  if (isPhone() && ws.dataset.view === 'text') requestAnimationFrame(() => {
    if (!P) return;
    const r = span.getBoundingClientRect(), top = pop.getBoundingClientRect().top, box = $('#pText');
    if (r.bottom > top - 24 || r.top < 70) box.scrollBy({ top: r.top - 90, behavior: 'smooth' });
  });
  else if (ws.dataset.view === 'pg') setTimeout(focusHl, 160);
}
const canSay = 'speechSynthesis' in self;
function sayWord(w){
  const he = speechSynthesis.getVoices().find(v => /^he|^iw/i.test(v.lang));
  if (!he && speechSynthesis.getVoices().length){ toast('אין קול בעברית בטלפון הזה'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(w); u.lang = 'he-IL'; if (he) u.voice = he; u.rate = .85;
  speechSynthesis.speak(u); track('act', { v: 'say' });
}
if (canSay) speechSynthesis.getVoices();

/* the keys that work right now, in one quiet line */
function paintKeys(){
  if (!P) return;
  $('#pKeys').textContent = $('#pFine').open ? '↑↓ חלופה · ←→ אות · N הבאה' : '↑↓ חלופה · ←→ מילה · N הבאה';
}
/* on a wide screen the editor stands next to its word: below it, or above it when there is no room */
function anchorOf(){
  const seen = el => { if (!el || !el.offsetParent || el.classList.contains('hidden')) return null; const r = el.getBoundingClientRect(); return r.width && r.bottom > 56 && r.top < innerHeight ? r : null; };
  return ws.dataset.view === 'pg' ? seen($('#pvHl')) || seen(P.span) : seen(P.span) || seen($('#pvHl'));
}
function placePop(){
  if (!P || isPhone()){ pop.style.left = pop.style.top = ''; return; }
  const a = anchorOf(), w = pop.offsetWidth, h = pop.offsetHeight, m = 10;
  const area = (ws.dataset.view === 'pg' ? $('#pPage') : $('#pText')).getBoundingClientRect();
  let left, top;
  if (a){
    left = a.left + a.width / 2 - w / 2;
    top = a.bottom + 8 + h <= innerHeight - m ? a.bottom + 8 : a.top - 8 - h >= area.top ? a.top - 8 - h : Math.max(area.top + m, innerHeight - m - h);
  } else { left = area.left + area.width / 2 - w / 2; top = area.top + m; }
  pop.style.left = Math.round(Math.min(Math.max(m, left), innerWidth - w - m)) + 'px';
  pop.style.top = Math.round(Math.max(m, top)) + 'px';
}
['#pText', '#pvScroll'].forEach(s => $(s).addEventListener('scroll', () => placePop(), { passive: true }));
addEventListener('resize', () => placePop());
function paintPop(syncInput = true){
  const v = joinWord(P.cs);
  $('#pWord').textContent = v;
  if (syncInput) $('#pIn').value = v;
  const more = P.flagged && openWords().length > 1;
  $('#pOkT').textContent = (sameNik(v, P.t.v) && P.t.check ? 'הניקוד נכון' : 'החלה') + (more ? ', הבאה' : '');
  pop.querySelectorAll('[data-k]').forEach((b, k) => { const on = sameNik(P.t.opts[k], v); b.classList.toggle('cur', on); b.setAttribute('aria-selected', on); });
  $('#pTiles').innerHTML = P.cs.map((c, k) => `<button data-i="${k}" class="${k === P.sel ? 'on' : ''}" ${isLetter(c.b) ? '' : 'disabled'}>${esc(c.b + c.m.join(''))}</button>`).join('');
  $('#pTiles').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { P.sel = +b.dataset.i; paintPop(); });
  const cur = P.cs[P.sel] || { b: '', m: [] };
  const vow = cur.m.find(m => VSET.has(m)) || '';
  pop.querySelectorAll('[data-v]').forEach(b => { b.classList.toggle('on', b.dataset.v === vow); b.querySelector('span').textContent = (isLetter(cur.b) ? cur.b : 'ב') + b.dataset.v; });
  pop.querySelectorAll('[data-mk]').forEach(b => { b.classList.toggle('on', cur.m.includes(b.dataset.mk)); if (b.dataset.mk === DAGESH) b.querySelector('span').textContent = (isLetter(cur.b) ? cur.b : 'ב') + DAGESH; });
  pop.querySelectorAll('.shin').forEach(b => b.classList.toggle('hidden', cur.b !== 'ש'));
  placePop();
}
function nextLetter(dir){ let k = P.sel; do { k += dir; } while (k >= 0 && k < P.cs.length && !isLetter(P.cs[k].b)); if (k >= 0 && k < P.cs.length) P.sel = k; }
function setVowel(m){
  const c = P.cs[P.sel]; if (!c || !isLetter(c.b)) return;
  c.m = c.m.filter(x => !VSET.has(x)); if (m) c.m.push(m);
  nextLetter(1); paintPop();
}
function toggleMark(mk){
  const c = P.cs[P.sel]; if (!c || !isLetter(c.b)) return;
  if (c.m.includes(mk)) c.m = c.m.filter(x => x !== mk);
  else { if (mk === SHIN || mk === SIN) c.m = c.m.filter(x => x !== SHIN && x !== SIN); c.m.push(mk); }
  paintPop();
}
/* confirms the word. During the review it moves straight to the next one; ←→ confirm without moving on */
async function commitPop({ advance = true } = {}){
  if (!P) return false;
  const { f, i, t, flagged } = P;
  let v = joinWord(P.cs).trim();
  if (!v) return false;
  /* the word keeps the exact spelling it or its alternative came with */
  v = [t.v, ...t.opts].find(o => sameNik(o, v)) || v;
  const norm = x => strip(x).replace(/[׳']/g, "'").replace(/[וי]/g, '');
  const all = $('#pAll')?.checked, save = $('#pSave').checked;
  if (norm(v) !== norm(t.w) && !await ask('האותיות שונות מהמילה המקורית', 'הניקוד שבחרתם משנה גם את אותיות המילה. להמשיך?', 'להמשיך')) return false;
  pushHistory();
  applyWord(t.w, v, all ? null : [f.id, i]);
  if (save){ fixes[t.w.replace(/׳/g, "'")] = v; saveFixes(fixes); toast('נשמר במילון'); }
  if (!advance) return true;
  const nx = flagged ? stepWord(1, { n: S.fields.indexOf(f), i }) : null;
  closePop();
  if (nx) gotoWord(nx.f, nx.i);
  else if (flagged && !isPhone()) setSide('rv');
  return true;
}
function closePop(){
  if (!P && pop.classList.contains('hidden')) return;
  pop.classList.add('hidden'); ws.classList.remove('has-pop'); pop.style.left = pop.style.top = '';
  document.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel'));
  P = null; paintHl(null);
}
/* the word before or after this one in reading order, flagged or not */
function stepAny(dir){
  const all = [];
  S.fields.forEach(f => { if (f.on === false || f.editing) return; f.tokens.forEach((t, i) => { if (!t.sep) all.push({ f, i }); }); });
  const at = all.findIndex(o => o.f === P.f && o.i === P.i);
  return at < 0 ? null : all[at + dir] || null;
}
async function moveWord(dir){
  const o = stepAny(dir); if (!o) return;
  if (!sameNik(joinWord(P.cs), P.t.v) && !await commitPop({ advance: false })) return;
  gotoWord(o.f, o.i);
}
/* a click anywhere else puts the word down; a click that rebuilt the editor is still inside it */
document.addEventListener('click', e => {
  if (!P || !e.target.isConnected || e.target.closest('#pop, .w, #pvSheet, .menu, dialog, .p-rv, .rvbar')) return;
  closePop();
});
document.addEventListener('keydown', e => {
  if ($('#ask').open) return;
  if (e.key === 'Escape'){
    if (menuBtn){ closeMenus(); return; }
    if (P){ e.preventDefault(); closePop(); return; }
    if (isPhone() && ws.dataset.side && !$('#vEdit').classList.contains('hidden')){ e.preventDefault(); setSide(''); }
    return;
  }
  if (!P) return;
  const act = document.activeElement, inText = act?.id === 'pIn';
  if (e.key === 'Enter' && !(act?.tagName === 'BUTTON' && !act.closest('.opt-list,.tiles,.vowels,.marks')) && act?.tagName !== 'SUMMARY'){ e.preventDefault(); commitPop(); return; }
  if (inText || e.ctrlKey || e.metaKey || e.altKey) return;
  const fine = $('#pFine').open, opts = P.t.opts;
  if (/^[1-9]$/.test(e.key) && opts[+e.key - 1]){ e.preventDefault(); P.cs = splitWord(opts[+e.key - 1]); paintPop(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
    e.preventDefault();
    const cur = joinWord(P.cs), at = opts.findIndex(o => sameNik(o, cur)), d = e.key === 'ArrowDown' ? 1 : -1;
    P.cs = splitWord(opts[at < 0 ? (d > 0 ? 0 : opts.length - 1) : (at + d + opts.length) % opts.length]); paintPop();
    pop.querySelector('.opt-list .cur')?.scrollIntoView({ block: 'nearest' });
  }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight'){
    e.preventDefault();
    const d = e.key === 'ArrowLeft' ? 1 : -1;   // right to left: left is forward
    if (fine){ nextLetter(d); paintPop(); } else moveWord(d);
  }
});

function applyWord(word, v, only){
  const touched = new Set(); let n = 0;
  S.fields.forEach(f => f.tokens.forEach((t, i) => {
    if (t.sep || t.w !== word) return;
    if (only && (only[0] !== f.id || only[1] !== i)) return;
    t.v = v; t.edited = v !== t.v0; t.check = false;
    if (!t.opts.includes(v)) t.opts = [v, ...t.opts];
    touched.add(f); n++;
  }));
  touched.forEach(f => drawField(f)); updateStats(); markDirty();
  if (n > 1) toast(`עודכנו ${n} הופעות`);
}

/* ---------- page preview ---------- */
let pvToken = 0, pvUrl = null;
const pvVisible = () => $('#pPage').offsetParent !== null || ws.classList.contains('pv-max');
const cvOn = () => !!self.Cv?.on;
async function setPage(p){
  if (S.kind !== 'pdf') return;
  self.Cv?.sync();
  S.page = Math.max(0, Math.min(S.pages-1, p));
  $('#pvLbl').textContent = `עמוד ${S.page+1} מתוך ${S.pages}`;
  $('#pvPrev').disabled = S.page === 0; $('#pvNext').disabled = S.page >= S.pages - 1;
  paintZoom(); paintFlags();
  if (!pvVisible()) return;
  const my = ++pvToken;
  const dpi = S.zoom > 1 || ws.classList.contains('pv-max') ? 170 : isPhone() ? 120 : 150;
  /* while editing, the page is the untouched picture and the marks live on top of it */
  const buf = await call('page', { page: S.page, dpi, out: S.showOut && S.rendered && !cvOn() });
  if (my !== pvToken) return;
  if (pvUrl) URL.revokeObjectURL(pvUrl);
  pvUrl = URL.createObjectURL(new Blob([buf], { type:'image/png' }));
  $('#pvImg').src = pvUrl;
  paintHl(P && !cvOn() ? P.f : null, P?.i);
  self.Cv?.refresh();
}
/* where a word sits on the picture, from its measured letters; null where only the line is known */
function wordBox(f, i){
  const it = f.overlay && fieldItems(f); if (!it) return null;
  for (let li = 0; li < f.overlay.length; li++){
    const g = f.overlay[li]; let x0 = Infinity, x1 = -Infinity;
    g.letters.forEach((L, k) => { const r = it.refs[li + ':' + k]; if (r && r.ti === i){ x0 = Math.min(x0, L.x0); x1 = Math.max(x1, L.x1); } });
    if (x1 > x0) return [x0, g.base - g.xh * 1.15, x1, g.base + g.xh * .4];
  }
  return null;
}
function tokenAt(f, x, y){
  const it = f.overlay && fieldItems(f); if (!it) return null;
  for (let li = 0; li < f.overlay.length; li++){
    const g = f.overlay[li];
    if (y < g.base - g.xh * 1.3 || y > g.base + g.xh * .7) continue;
    const k = g.letters.findIndex(L => x >= L.x0 - 2 && x <= L.x1 + 2), r = k >= 0 && it.refs[li + ':' + k];
    if (r) return r.ti;
  }
  return null;
}
const pct = (b, sz) => `left:${b[0] / sz[0] * 100}%;top:${b[1] / sz[1] * 100}%;width:${(b[2] - b[0]) / sz[0] * 100}%;height:${(b[3] - b[1]) / sz[1] * 100}%`;
/* lights up the word on the page, or its line, from the coordinates the engine reports */
function paintHl(f, i){
  const el = $('#pvHl'), size = f && S.sizes && S.sizes[f.page];
  const box = size && f.page === S.page ? (i != null && wordBox(f, i)) || f.rect : null;
  if (!box){ el.classList.add('hidden'); return; }
  el.style.cssText = pct(box, size);
  el.classList.remove('hidden');
}
/* the words still waiting for a check, marked on the page itself */
function paintFlags(){
  const box = $('#pvFlags'), sz = S.sizes && S.sizes[S.page];
  if (!sz || S.kind !== 'pdf'){ box.innerHTML = ''; return; }
  box.innerHTML = openWords().filter(o => o.f.page === S.page).map(o => { const b = wordBox(o.f, o.i); return b ? `<i style="${pct(b, sz)}"></i>` : ''; }).join('');
}
/* brings the lit word to the middle of what is visible; on the phone the sheet covers the bottom */
function focusHl(){
  const el = $('#pvHl'), sc = $('#pvScroll');
  if (el.classList.contains('hidden') || !sc.offsetParent) return;
  const r = el.getBoundingClientRect(), s = sc.getBoundingClientRect();
  const h = isPhone() && P ? Math.min(s.height, pop.getBoundingClientRect().top - s.top) : s.height;
  sc.scrollBy({ top: r.top - s.top - h / 2 + r.height / 2, left: r.left - s.left - s.width / 2 + r.width / 2, behavior: 'smooth' });
}
/* clicking a word on the page opens it; where only the line is known, the line opens in the text */
$('#pvSheet').onclick = e => {
  if (cvOn()) return;
  const size = S.sizes && S.sizes[S.page]; if (!size) return;
  const r = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * size[0], y = (e.clientY - r.top) / r.height * size[1];
  for (const k of S.fields){
    if (k.page !== S.page || k.editing) continue;
    const i = tokenAt(k, x, y), sp = i != null && $(`#f${k.id} [data-i="${i}"]`);
    if (sp){ closeMenus(); openPop(k, i, sp); return; }
  }
  const f = S.fields.find(k => k.page === S.page && k.rect && x >= k.rect[0] - 4 && x <= k.rect[2] + 4 && y >= k.rect[1] - 2 && y <= k.rect[3] + 2);
  closePop();
  if (!f) return;
  setView('text');
  const el = $('#f'+f.id); if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
};
function paintZoom(){
  S.zoom = S.zoom || 1;
  /* a tall page keeps a readable width instead of stretching across a wide screen */
  const sz = S.sizes && S.sizes[S.page], sc = $('#pvScroll').clientHeight;
  const cap = isPhone() ? 0 : sz && sz[1] > sz[0] ? 780 : sc > 100 && sz ? Math.min(1240, Math.floor((sc - (cvOn() ? 92 : 32)) * sz[0] / sz[1])) : 1240;
  $('#pvSheet').style.width = cap ? `calc(min(100%, ${cap}px) * ${S.zoom})` : S.zoom * 100 + '%';
  $('#pvZoomV').textContent = Math.round(S.zoom * 100) + '%';
  $('#pvZoomOut').disabled = S.zoom <= 1; $('#pvZoomIn').disabled = S.zoom >= zoomMax();
  self.Cv?.refresh();
}
addEventListener('resize', () => { if (S.fields.length && !$('#vEdit').classList.contains('hidden')) paintZoom(); });
const zoomMax = () => cvOn() ? 6 : 3;
const zoomBy = d => { const was = S.zoom; S.zoom = Math.max(1, Math.min(zoomMax(), +(S.zoom + d * (cvOn() ? 2 : 1)).toFixed(2))); paintZoom(); if ((was > 1) !== (S.zoom > 1)) setPage(S.page); };
$('#pvZoomIn').onclick = () => zoomBy(.25);
$('#pvZoomOut').onclick = () => zoomBy(-.25);
$('#pvPrev').onclick = () => setPage(S.page-1);
$('#pvNext').onclick = () => setPage(S.page+1);
let tx = null;
/* two fingers zoom around the point between them, and move the page */
{
  const sc = $('#pvScroll'), sheet = $('#pvSheet'); let pin = null, raf = 0;
  const two = e => { const [a, b] = e.touches; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
  sc.addEventListener('touchstart', e => {
    if (e.touches.length !== 2) return;
    e.preventDefault(); self.Cv?.cancel(); tx = null;
    const t = two(e), r = sheet.getBoundingClientRect();
    pin = { d: t.d, z: S.zoom || 1, fx: (t.x - r.left) / r.width, fy: (t.y - r.top) / r.height, was: S.zoom || 1 };
  }, { passive: false });
  sc.addEventListener('touchmove', e => {
    if (!pin || e.touches.length !== 2) return;
    e.preventDefault();
    const t = two(e);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!pin) return;
      S.zoom = Math.max(1, Math.min(zoomMax(), +(pin.z * t.d / pin.d).toFixed(3)));
      paintZoom();
      const r = sheet.getBoundingClientRect();
      sc.scrollBy(r.left + pin.fx * r.width - t.x, r.top + pin.fy * r.height - t.y);
    });
  }, { passive: false });
  const end = e => { if (!pin || e.touches.length >= 2) return; const was = pin.was; pin = null; if ((was > 1) !== (S.zoom > 1)) setPage(S.page); };
  sc.addEventListener('touchend', end); sc.addEventListener('touchcancel', end);
  addEventListener('gesturestart', e => { if (cvOn()) e.preventDefault(); });
}
$('#pvScroll').addEventListener('touchstart', e => { tx = S.zoom > 1 || cvOn() ? null : e.touches[0].clientX; }, { passive: true });
$('#pvScroll').addEventListener('touchend', e => { if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(dx) > 50) setPage(S.page + (dx > 0 ? 1 : -1)); });
$('#pvOrig').onclick = () => { S.showOut = false; $('#pvOrig').classList.add('on'); $('#pvOut').classList.remove('on'); setPage(S.page); };
$('#pvOut').onclick = async () => {
  if (!S.rendered || S.dirty) await doRender();
  S.showOut = true; $('#pvOut').classList.add('on'); $('#pvOrig').classList.remove('on'); setPage(S.page);
};

/* ---------- render & download ---------- */
function setMsg(t, kind){ const m = $('#renderMsg'); m.textContent = t; m.classList.toggle('ok', kind === 'ok'); m.classList.toggle('busy', kind === 'busy'); }
function editsCount(){ let n = 0; for (const f of S.fields){ if (f.textEdited) n++; for (const t of f.tokens) if (t.edited) n++; } return n; }

/* every change re-renders the vocalized preview automatically */
let renderTimer = null, rendering = null, renderAgain = false;
function markDirty(){ S.dirty = true; touchDoc(); scheduleRender(); }
function scheduleRender(delay = 650){
  clearTimeout(renderTimer);
  if (S.kind !== 'pdf'){ S.dirty = false; setMsg('נשמר', 'ok'); return; }
  setMsg('מעדכן…', 'busy');
  renderTimer = setTimeout(() => doRender().then(() => { if (S.showOut && !cvOn()) setPage(S.page); }).catch(() => {}), delay);
}
/* the marks of a field, or null when its letters no longer match the picture (then it is retyped) */
function fieldLetters(f){
  const cs = [];
  f.tokens.forEach((t, ti) => { if (!t.sep) splitWord(t.v).forEach((c, ci) => { if (/[\u05D0-\u05EA]/.test(c.b)) cs.push({ ...c, ti, ci }); }); });
  return cs;
}
function fieldItems(f){ return S.ovOff || !f.overlay ? null : OverlayNikud.items(f.overlay, fieldLetters(f), f.hand); }
function fieldMarks(f){ const it = fieldItems(f); return it && OverlayNikud.toGroups(it); }
async function doRender(){
  if (rendering){ renderAgain = true; return rendering; }
  setMsg('מעדכן…', 'busy');
  rendering = (async () => {
    try {
      const fields = S.fields.filter(f => f.on !== false).map(f => {
        /* a line too faint to measure stays exactly as it is: better no nikud than a damaged design */
        const skipped = skippedField(f);
        if (!!f.skipped !== skipped){ f.skipped = skipped; drawField(f); }
        if (skipped) return null;
        const marks = fieldMarks(f);
        const stuck = !marks && !!f.scanned && !!f.lines?.length && f.lines.every(x => x.keep);
        if (!!f.stuck !== stuck){ f.stuck = stuck; drawField(f); }
        const { tokens, tokens0, draft, busy, textEdited, editing, on, overflow, low, overlay, hand, ...rest } = f;
        return { ...rest, marks, final: fieldText({ tokens }) };
      }).filter(Boolean);
      /* marks placed freely on a picture travel as a field of their own that only draws */
      if (!S.ovOff) for (const p of new Set([...(S.free || []), ...(S.objs || [])].map(x => x.page)))
        fields.push({ id: -1 - p, page: p, scanned: true, text: '', final: '', lines: [],
          marks: OverlayNikud.toGroups((S.free || []).filter(x => x.page === p).map(OverlayNikud.free)),
          objs: (S.objs || []).filter(o => o.page === p).map(o => o.type === 'cover' ? o : { type: 'text', x: o.x, y: o.y, size: o.size, bold: !!o.bold, color: o.color.map(Math.round), lines: (o.nik !== false && o.voc ? o.voc : o.text).split('\n') }) });
      const opts = { mode: S.mode, title:true, body:true, q:true, font_scale: $('#oScale').value/100 };
      const res = await call('render', { fields, opts });
      S.fields.forEach(f => { const was = f.overflow; f.overflow = res.overflow.includes(f.id); if (was !== f.overflow) drawField(f); });
      S.rendered = true; S.dirty = false;
      if (!S.thumb) makeThumb();
      setMsg(res.overflow.length ? `${res.overflow.length} שורות הוקטנו כדי להיכנס` : 'נשמר', res.overflow.length ? '' : 'ok');
    } catch(e){ setMsg(sayError(e)); throw e; }
    finally { rendering = null; }
  })();
  const r = await rendering;
  if (renderAgain){ renderAgain = false; return doRender(); }
  return r;
}

/* a document saved before thumbnails existed gets one the first time it is listed, and keeps it */
async function thumbOf(id){
  const src = await DB.get('src', id); if (!src) return '';
  const buf = await src.arrayBuffer();
  const png = await call('thumb', { pdf: buf, dpi: 40 }, [buf]);
  const url = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(new Blob([png], { type: 'image/png' })); });
  const d = await DB.get('docs', id);
  if (d && !d.thumb){ d.thumb = url; await DB.put('docs', d); }
  return url;
}
async function makeThumb(){
  const id = S.id;
  try {
    const buf = await call('page', { page: 0, dpi: 40, out: true });
    const url = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(new Blob([buf], { type: 'image/png' })); });
    if (S.id === id){ S.thumb = url; touchDoc(); }
  } catch {}
}

/* ---------- changes made from the picture ---------- */
/* reads one area of a page and adds what it finds, in place of the lines that were there */
async function scanArea(p, box){
  const sizes = S.sizes, dpi = pageDpi(sizes, p, 3000), k = dpi / 72, pad = 6;
  const bmp = await createImageBitmap(new Blob([await call('page', { page: p, dpi, out: false })], { type: 'image/png' }));
  const full = document.createElement('canvas'); full.width = bmp.width; full.height = bmp.height;
  const g = full.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, full.width, full.height); g.drawImage(bmp, 0, 0);
  const ox = Math.max(0, Math.round(box[0] * k) - pad), oy = Math.max(0, Math.round(box[1] * k) - pad);
  const w = Math.min(full.width - ox, Math.round((box[2] - box[0]) * k) + pad * 2), h = Math.min(full.height - oy, Math.round((box[3] - box[1]) * k) + pad * 2);
  const crop = document.createElement('canvas'); crop.width = w; crop.height = h;
  crop.getContext('2d').drawImage(full, -ox, -oy);
  const r = await fetch('/api/ocr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: crop.toDataURL('image/jpeg', .92).split(',')[1] }) });
  if (!r.ok) throw new Error('vision ' + r.status);
  const pages = (await r.json()).pages;
  /* the answer speaks in the area's pixels: move it back onto the page */
  const shift = v => { if (Array.isArray(v)) v.forEach(shift); else if (v && typeof v === 'object'){ if (v.vertices) v.vertices.forEach(q => { q.x = (q.x || 0) + ox; q.y = (q.y || 0) + oy; }); else Object.values(v).forEach(shift); } };
  shift(pages);
  const paras = ocrToParas(visionToData(pages));
  if (!paras.flat().length) throw new Error('לא נמצא טקסט בעברית באזור הזה');
  const geo = OverlayNikud.measure(full, pages, paras, 72 / dpi);
  const found = await call('prepareScan', { pages: [{ page: p, dpi, paras }] });
  if (!found.length) throw new Error('לא נמצא טקסט בעברית באזור הזה');
  let id = Math.max(...S.fields.map(f => f.id)) + 1;
  await vocalizeAll(found);
  found.forEach(f => {
    const ls = f.lines.map(x => geo[x.ov]);
    Object.assign(f, { id: id++, ovPage: true, on: true, textEdited: false, tokens0: cloneTokens(f.tokens) });
    if (ls.length && ls.every(Boolean)) f.overlay = ls;
    const L = new Set((f.low || []).map(x => x.replace(/[^א-ת]/g, '')));
    f.tokens.forEach(t => { if (!t.sep && L.has(t.w.replace(/[^א-ת]/g, ''))){ t.check = true; t.ocr = true; } });
  });
  pushHistory();
  const inside = f => { if (f.page !== p || !f.rect) return false; const x = (f.rect[0] + f.rect[2]) / 2, y = (f.rect[1] + f.rect[3]) / 2; return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]; };
  S.fields = [...S.fields.filter(f => !inside(f)), ...found].sort((a, b) => a.page - b.page || a.rect[1] - b.rect[1]);
  S.rvTotal = Math.max(S.rvTotal || 0, openWords().length);
  renderCards(); markDirty();
  return { fit: found.some(f => f.overlay) };
}
/* a letter's places when there is no measured letter to take them from */
function letterAtSpan(g, c, x0, x1, i){
  const cx = (x0 + x1) / 2, my = g.base - g.xh * .5, top = g.base - g.xh - g.gap, o = { c, i, x0, x1, dg: [cx, my, 1], ho: [x0 + g.r * .5, top] };
  if (c === 'ו'){ o.ho = [cx, top]; o.su = [x0 - g.r * 1.15, my]; }
  if (c === 'ש'){ o.sh = [x1 - g.r, top]; o.si = [x0 + g.r, top]; }
  return o;
}
function wordLetters(f, i){
  const it = fieldItems(f); if (!it) return null;
  for (let li = 0; li < f.overlay.length; li++){
    const ks = f.overlay[li].letters.map((L, k) => k).filter(k => it.refs[li + ':' + k]?.ti === i);
    if (ks.length) return { li, ks };
  }
  return null;
}
/* the word was read wrong: the picture stays, the letters and the nikud follow what is really written there */
async function fixWord(f, i, word){
  const at = wordLetters(f, i);
  if (!at){ toast('אפשר לתקן רק מילה עם ניקוד בתמונה'); return false; }
  const draft = f.tokens.map((t, k) => k === i ? word : t.v).join('');
  const [data] = await dictaAll([draft]);
  const g = f.overlay[at.li], old = at.ks.map(k => g.letters[k]), next = [...strip(word)].filter(c => /[א-ת]/.test(c));
  if (!next.length){ toast('צריך לכתוב מילה בעברית'); return false; }
  const x0 = Math.min(...old.map(L => L.x0)), x1 = Math.max(...old.map(L => L.x1)), w = (x1 - x0) / next.length;
  const made = next.map((c, j) => {
    if (next.length !== old.length) return letterAtSpan(g, c, x1 - w * (j + 1), x1 - w * j, old[0].i);
    const L = old[j], base = letterAtSpan(g, c, L.x0, L.x1, L.i);
    return { ...base, ...L, c, su: c === 'ו' ? L.su || base.su : undefined, sh: c === 'ש' ? L.sh || base.sh : undefined, si: c === 'ש' ? L.si || base.si : undefined };
  });
  const letters = [...g.letters]; letters.splice(at.ks[0], at.ks.length, ...made);
  pushHistory();
  f.overlay = f.overlay.map((x, li) => li === at.li ? { ...x, letters } : x);
  f.tokens = toTokens(data); f.tokens0 = cloneTokens(f.tokens); f.text = strip(draft); f.textEdited = false;
  if (f.hand && next.length !== old.length){ for (const k of Object.keys(f.hand)) if (k.startsWith(at.li + ':')) delete f.hand[k]; if (!Object.keys(f.hand).length) f.hand = null; }
  if (!fieldItems(f)){ undo(); toast('לא הצלחנו להתאים את המילה לאותיות שבתמונה'); return false; }
  drawField(f); updateStats();
  return true;
}
/* the person asked to change what the picture says: the word is covered and a new one is written over it */
async function replaceWord(f, i, word){
  const at = wordLetters(f, i);
  if (!at){ toast('אפשר להחליף רק מילה עם ניקוד בתמונה'); return false; }
  const draft = f.tokens.map((t, k) => k === i ? word : t.v).join('');
  const [data] = await dictaAll([draft]);
  const nt = toTokens(data).filter(t => !t.sep), bare = strip(word), hit = nt.find(t => t.w === bare);
  const voc = hit ? hit.v : word;
  const g = f.overlay[at.li], old = at.ks.map(k => g.letters[k]), x0 = Math.min(...old.map(L => L.x0)), x1 = Math.max(...old.map(L => L.x1));
  const c = document.createElement('canvas').getContext('2d'), bold = g.r / g.xh > .075;
  let size = g.xh / .68;
  c.font = `${bold ? 700 : 400} ${size}px Heebo`;
  const span = (x1 - x0) * 1.15, tw = c.measureText(word).width;
  if (tw > span) size *= span / tw;
  pushHistory();
  const t = f.tokens[i]; t.v = t.w; t.rep = voc; t.edited = true; t.check = false;
  const id = Date.now().toString(36);
  S.objs = [...(S.objs || []),
    { id: 'c' + id, page: f.page, type: 'cover', rect: [x0 - g.r, g.base - g.xh * 1.15, x1 + g.r, g.base + g.xh * .45], color: g.bg },
    { id: 't' + id, page: f.page, type: 'text', x: x1, y: g.base, size: +size.toFixed(1), bold, color: g.ink, text: word, voc, nik: true }];
  drawField(f); updateStats();
  return true;
}

/* ---------- document settings ---------- */
const KIND_SW = { oTitle:'title', oBody:'body', oQ:'q' };
function setOn(pred, on){ pushHistory(); S.fields.forEach(f => { if (pred(f) && f.on !== on){ f.on = on; drawField(f); } }); updateStats(); markDirty(); }
Object.entries(KIND_SW).forEach(([id, k]) => $('#'+id).onchange = e => setOn(f => f.kind === k, e.target.checked));
function syncKindSwitches(){ Object.entries(KIND_SW).forEach(([id, k]) => { const fs = S.fields.filter(f => f.kind === k); if (fs.length) $('#'+id).checked = fs.some(f => f.on !== false); }); }
$('#allOn').onclick = () => setOn(() => true, true);
$('#allOff').onclick = () => setOn(() => true, false);
$('#oScale').oninput = e => { $('#oScaleV').textContent = e.target.value+'%'; markDirty(); };
$('#oKeep').onchange = e => { S.ovOff = !e.target.checked; self.Cv?.sync(); renderCards(); markDirty(); };
$('#oMarks').onchange = e => { document.body.classList.toggle('no-marks', !e.target.checked); pref.set('marks', e.target.checked ? '1' : '0'); };
if (pref.get('marks', '1') === '0'){ $('#oMarks').checked = false; document.body.classList.add('no-marks'); }
/* one spelling, chosen on the home screen before the nikud and changed later in the settings */
function syncSpellSeg(){ document.querySelectorAll('#spellSeg button, #spellHome button').forEach(b => b.classList.toggle('on', b.dataset.v === SPELL)); }
syncSpellSeg();
document.querySelectorAll('#spellSeg button, #spellHome button').forEach(b => b.onclick = () => {
  if (SPELL === b.dataset.v) return;
  SPELL = b.dataset.v; pref.set('spell', SPELL); syncSpellSeg();
  if (!S.fields.length) return;
  pushHistory();
  S.fields.forEach(f => { f.tokens.forEach(t => { if (!t.sep && !t.edited) applyDefault(t); }); f.tokens0.forEach(t => { if (!t.sep) applyDefault(t); }); });
  renderCards(); markDirty();
});
$('#resetAll').onclick = async () => {
  if (!await ask('לאפס את כל התיקונים?', RM() ? 'כל התיקונים במסמך יבוטלו והטקסט יחזור להיות בלי ניקוד.' : 'כל התיקונים במסמך יבוטלו והטקסט יחזור לניקוד האוטומטי.', 'איפוס')) return;
  pushHistory();
  S.fields.forEach(f => { f.editing = false; f.on = true; f.textEdited = false; f.hand = null; f.tokens = cloneTokens(f.tokens0); });
  S.free = []; S.objs = []; self.Cv?.refresh();
  ['oTitle','oBody','oQ'].forEach(id => $('#'+id).checked = true);
  renderCards(); markDirty(); toast('התיקונים אופסו');
};

/* ---------- download ---------- */
const outName = () => ($('#oName').value.trim() || S.name + OUT_SUFFIX(S.op)).replace(/[\\/:*?"<>|]/g, '_');
function save(blob, name){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/* the document as one file in the format it came in: a picture stays a picture, a Word file stays Word.
   The same file is downloaded on the computer and shared or saved on the phone. */
async function mainFile(){
  clearTimeout(renderTimer);
  if (S.kind !== 'pdf') return { ...await wordFile(), fmt: 'word' };
  if (S.dirty || !S.rendered) await doRender();
  return imageOut() ? { ...await imageFile(0), fmt: 'image' } : { ...await pdfFile(), fmt: 'pdf' };
}
async function downloadMain(){
  const { blob, name, fmt } = await mainFile();
  save(blob, name); dlDone(fmt); toast('הקובץ הורד');
}
$('#dlBtn').onclick = async () => {
  if (isPhone()){ self.Done?.open(); return; }   // on the phone the end of the work is one screen: share, save, copy
  const btn = $('#dlBtn'); btn.disabled = true;
  try { await downloadMain(); }
  catch(e){ track('err', { v: 'download' }); toast('ההורדה נכשלה. ' + sayError(e)); }
  btn.disabled = false;
};
/* one picture in, one picture out; anything longer is a PDF first */
const imageOut = () => S.isImg && S.pages === 1;
async function pdfFile(){ return { blob: new Blob([await call('download')], { type:'application/pdf' }), name: outName() + '.pdf' }; }
async function savePdf(){ const f = await pdfFile(); save(f.blob, f.name); }
async function imageFile(page){
  /* a single picture comes back at its own size, not resampled */
  const sz = S.sizes[page], dpi = S.imgPx && sz ? S.imgPx * 72 / Math.max(sz[0], sz[1]) : 220;
  const buf = await call('page', { page, dpi, out: true });
  return { blob: new Blob([buf], { type:'image/png' }), name: outName() + (S.pages > 1 ? `_עמוד_${page + 1}` : '') + '.png' };
}
async function saveImage(page){ const f = await imageFile(page); save(f.blob, f.name); }
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/* a Word file keeps its own design; anything else becomes a simple right-to-left document */
async function wordFile(){
  let buf;
  if (S.kind === 'docx'){
    const c = S.src.slice(0);
    buf = await call('docxRender', { docx: c, fields: S.fields.filter(f => f.on !== false).map(f => ({ part: f.part, k: f.k, final: fieldText(f) })) }, [c]);
  } else buf = await call('textDocx', { text: fullText() });
  return { blob: new Blob([buf], { type: DOCX }), name: outName() + '.docx' };
}
async function saveWord(){ const f = await wordFile(); save(f.blob, f.name); }
function paintFormat(){
  const img = imageOut(), pdf = S.kind === 'pdf';
  $('#dlFmt').textContent = !pdf ? 'Word' : img ? 'תמונה' : 'PDF'; $('#rvDlT').textContent = 'הורדת ' + $('#dlFmt').textContent; $('#oExt').textContent = !pdf ? '.docx' : img ? '.png' : '.pdf';
  $('#altDl').classList.toggle('hidden', !pdf); $('#wordDl').classList.toggle('hidden', !pdf);
  $('#altT').textContent = img ? 'הורדה כ-PDF' : 'העמוד הזה כתמונה';
  $('#altS').textContent = img ? 'אותו עיצוב, בקובץ PDF' : 'קובץ PNG של העמוד שבתצוגה';
}
$('#altDl').onclick = async () => {
  closeMenus();
  try {
    clearTimeout(renderTimer);
    if (S.dirty || !S.rendered) await doRender();
    if (imageOut()) await savePdf(); else await saveImage(S.page);
    dlDone(imageOut() ? 'pdf' : 'image');
    toast('הקובץ הורד');
  } catch(e){ track('err', { v: 'download' }); toast('ההורדה נכשלה. ' + sayError(e)); }
};
$('#wordDl').onclick = async () => { closeMenus(); try { await saveWord(); dlDone('word'); toast('הקובץ הורד'); } catch(e){ track('err', { v: 'download' }); toast('ההורדה נכשלה. ' + sayError(e)); } };
$('#oName').oninput = touchDoc;
$('#exBtn').onclick = e => { e.stopPropagation(); if (menuBtn === e.currentTarget) closeMenus(); else openMenu($('#exMenu'), e.currentTarget); };
/* the whole nikud text as one plain text: sections in reading order, a blank line between them */
const fullText = () => S.fields.map((f, i) => (i ? f.gap ?? '\n\n' : '') + (f.on !== false ? f.tokens.map(t => t.rep ?? t.v).join('') : f.text).trim()).join('');
$('#copyBtn').onclick = async () => {
  closeMenus();
  const t = fullText();
  try { await navigator.clipboard.writeText(t); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
    if (!ok){ toast('ההעתקה נכשלה'); return; }
  }
  dlDone('copy');
  toast(RM() ? 'כל הטקסט בלי ניקוד הועתק' : 'כל הטקסט המנוקד הועתק');
};
$('#txtDl').onclick = () => { closeMenus(); dlDone('txt'); save(new Blob(['﻿' + fullText()], { type: 'text/plain;charset=utf-8' }), outName() + '.txt'); };
window.addEventListener('beforeunload', e => { if (S.fields.length && !S.savedOk && editsCount()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- dictionary page ---------- */
function loadDict(){
  fixes = loadFixes();
  const q = strip($('#dSearch').value.trim());
  const all = Object.entries(fixes).sort((a, b) => a[0].localeCompare(b[0], 'he'));
  const rows = q ? all.filter(([w]) => w.includes(q)) : all;
  $('#dCount').textContent = all.length;
  $('#dRows').innerHTML = rows.length
    ? `<div class="li head"><span>מילה</span><span>ניקוד</span><span></span></div>` + rows.map(([w, v]) =>
      `<div class="li"><span>${esc(w)}</span><span class="v">${esc(v)}</span><button class="ib" data-del="${esc(w)}" aria-label="מחיקת ${esc(w)}" title="מחיקה"><svg class="ic"><use href="#i-x"/></svg></button></div>`).join('')
    : `<div class="empty">${q ? 'לא נמצאו מילים' : 'המילון ריק. הוסיפו מילה ראשונה למעלה.'}</div>`;
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { delete fixes[b.dataset.del]; saveFixes(fixes); loadDict(); });
}
$('#dSearch').oninput = loadDict;
$('#dExport').onclick = () => save(new Blob([JSON.stringify(loadFixes(), null, 1)], { type:'application/json' }), 'nekuda-dictionary.json');
$('#dImport').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (typeof data !== 'object' || Array.isArray(data)) throw 0;
    let n = 0; fixes = loadFixes();
    for (const [w, v] of Object.entries(data)) if (typeof w === 'string' && typeof v === 'string' && w.trim() && v.trim()) { fixes[strip(w.trim())] = v.trim(); n++; }
    saveFixes(fixes); loadDict(); toast(`יובאו ${n} מילים`);
  } catch { toast('הקובץ אינו מילון תקין'); }
};
$('#dReset').onclick = async () => {
  if (!await ask('לחזור למילון ברירת המחדל?', 'כל המילים שהוספתם יימחקו מהמילון.', 'מחיקה וחזרה')) return;
  saveFixes({ ...DEFAULT_FIXES }); loadDict(); toast('המילון אופס');
};
$('#dAdd').onclick = () => {
  const w = strip($('#dWord').value.trim()).replace(/׳/g, "'"), v = $('#dVoc').value.trim();
  if (!w || !v) return toast('צריך למלא את שני השדות');
  fixes[w] = v; saveFixes(fixes); track('act', { v: 'dict_add' });
  $('#dWord').value = ''; $('#dVoc').value = ''; loadDict(); toast('נוסף למילון');
};
['dWord','dVoc'].forEach(id => $('#'+id).addEventListener('keydown', e => { if (e.key === 'Enter') $('#dAdd').click(); }));

route();
