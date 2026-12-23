/* The phone as an app: sheets, installing, the home screen, the bar, the done screen and sharing.
   Loaded after app.js and canvas.js, and uses what they define (S, DB, show, pick, toast, track...).
   The computer is the same app: the same home, bar and sheets, laid out for a wide screen. Only the camera,
   the scanner step and the first-visit screens stay on the phone. */

/* ---------- the back button closes what is open, as in an app ----------
   Opening a sheet adds a step to the history; back takes it away and closes the sheet, nothing else.
   Closing it from the page takes the step back quietly. */
const Back = (() => {
  let quiet = false, onBack = null;
  addEventListener('popstate', e => {
    if (quiet){ quiet = false; e.stopImmediatePropagation(); return; }
    if (onBack){ const f = onBack; onBack = null; e.stopImmediatePropagation(); f(); }
  }, true);   // before the app's own router
  return {
    push(close){ if (!(history.state && history.state.layer)) history.pushState({ layer: true }, '', location.href); onBack = close; },
    /* how: 'back' the back button already took the step; 'keep' another layer takes this one's step; 'nav' a new screen follows, so the step is reused in place */
    done(how){ if (!onBack) return; onBack = null; if (how === 'back' || how === 'keep' || !(history.state && history.state.layer)) return; if (how === 'nav') history.replaceState(null, '', location.href); else { quiet = true; history.back(); } },
  };
})();

/* ---------- sheets: one at a time, rising from the bottom over a dimmed screen ---------- */
const Sheet = (() => {
  const scrim = $('#sheetScrim');
  let open = null, back = null;
  /* clear: the screen behind stays undimmed, for choices whose result shows on it (a color) */
  function show(id, o = {}){
    if (open) hide(true, 'keep');
    closeMenus(); closePop();
    open = $('#' + id); back = document.activeElement;
    open.classList.remove('hidden'); scrim.classList.remove('hidden'); scrim.classList.toggle('clear', !!o.clear);
    Back.push(() => hide(false, 'back'));
    document.body.classList.add('sheet-on');
    requestAnimationFrame(() => (open.querySelector('[autofocus]') || open.querySelector('.sheet-b button, .sheet-b input, [data-close]'))?.focus({ preventScroll: true }));
  }
  function hide(quick, how){
    if (!open) return;
    Back.done(how);
    const el = open; open = null;
    el.classList.add('hidden'); el.style.transform = '';
    scrim.classList.add('hidden'); scrim.classList.remove('clear'); document.body.classList.remove('sheet-on');
    if (!quick) back?.focus?.({ preventScroll: true });
  }
  scrim.onclick = () => hide();
  document.querySelectorAll('.sheet [data-close]').forEach(b => b.addEventListener('click', () => hide()));
  addEventListener('keydown', e => { if (e.key === 'Escape' && open && !$('#ask').open){ e.preventDefault(); e.stopPropagation(); hide(); } }, true);
  /* the sheet follows a finger down from its top, and closes past a short pull */
  document.querySelectorAll('.sheet').forEach(el => {
    let y0 = null, dy = 0;
    el.addEventListener('touchstart', e => { y0 = e.target.closest('.sheet-h') ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    el.addEventListener('touchmove', e => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); el.style.transform = `translateY(${dy}px)`; }, { passive: true });
    el.addEventListener('touchend', () => { if (y0 === null) return; y0 = null; el.style.transform = ''; if (dy > 80) hide(); });
  });
  return { show, hide, get open(){ return open && open.id; } };
})();

/* the text box is a sheet of its own: from the bottom on the phone, in the middle on the computer */
function openText(){
  srcTab('text');
  if (!document.body.classList.contains('txt-open')){ document.body.classList.add('txt-open'); $('#sheetScrim').classList.remove('hidden'); Back.push(() => closeText('back')); }
  setTimeout(() => $('#txtIn').focus(), 60);
}
function closeText(how){
  if (!document.body.classList.contains('txt-open')) return;
  Back.done(typeof how === 'string' ? how : undefined);
  document.body.classList.remove('txt-open'); $('#sheetScrim').classList.add('hidden'); srcTab('file');
}
$('#txtClose').onclick = closeText;
$('#sheetScrim').addEventListener('click', closeText);
$('#txtGo').addEventListener('click', () => { if (!document.body.classList.contains('txt-open')) return; Back.done('nav'); document.body.classList.remove('txt-open'); $('#sheetScrim').classList.add('hidden'); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('txt-open')){ e.preventDefault(); closeText(); } });

/* the full list of recent documents, with deleting, is a sheet too */
function openRecent(){ Sheet.hide(true, 'keep'); document.body.classList.add('rec-open'); $('#sheetScrim').classList.remove('hidden'); Back.push(() => closeRecent('back')); }
function closeRecent(how){ if (!document.body.classList.contains('rec-open')) return; Back.done(typeof how === 'string' ? how : undefined); document.body.classList.remove('rec-open'); $('#sheetScrim').classList.add('hidden'); }
$('#recClose').onclick = closeRecent;
$('#sheetScrim').addEventListener('click', closeRecent);

/* ---------- installing ----------
   Chrome, Edge and Samsung offer the install prompt; it is kept and shown from our own button.
   iPhone and iPad have no prompt: the sheet shows the two taps instead. Other browsers get the menu path. */
const Install = (() => {
  let prompt = null;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const can = () => !standalone() && (!!prompt || ios || isPhone());
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; paint(); });
  addEventListener('appinstalled', () => { prompt = null; pref.set('installed', '1'); paint(); Sheet.hide(); toast(isPhone() ? 'נקודה הותקנה. אפשר לפתוח אותה מהמסך הראשי' : 'נקודה הותקנה. אפשר לפתוח אותה מתפריט התחל או משורת המשימות'); track('act', { v: 'app_installed' }); });
  function paint(){ document.querySelectorAll('.inst-btn').forEach(b => b.classList.toggle('hidden', !can())); }
  function open(){
    $('#instGoBox').classList.toggle('hidden', !prompt);
    $('#instIos').classList.toggle('hidden', !!prompt || !ios);
    $('#instOther').classList.toggle('hidden', !!prompt || ios);
    Sheet.show('instSheet'); track('act', { v: 'install_open' });
  }
  $('#instGo').onclick = async () => {
    if (!prompt) return;
    const p = prompt; prompt = null;
    p.prompt();
    try { await p.userChoice; } catch {}
    Sheet.hide(); paint();
  };
  document.querySelectorAll('.inst-btn').forEach(b => b.addEventListener('click', open));
  /* once, after the first document someone takes away, the app offers itself */
  function nudge(){
    if (!can() || pref.get('instAsked', '') || !isPhone()) return;
    pref.set('instAsked', '1'); setTimeout(open, 900);
  }
  matchMedia('(display-mode: standalone)').addEventListener?.('change', paint);
  paint();
  return { open, nudge, paint, standalone };
})();
document.documentElement.classList.toggle('standalone', Install.standalone());

/* ---------- the home screen ---------- */
const Home = (() => {
  let hasDocs = false, making = false;
  const DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
  const fmtN = new Intl.NumberFormat('he');
  const ymd = d => d.toLocaleDateString('en-CA');
  /* this week, Sunday to Saturday: one dot a day, bigger the more words got nikud */
  function week(){
    let days = {};
    try { days = JSON.parse(pref.get('days', '{}')); } catch {}
    const now = new Date(), start = new Date(now); start.setDate(now.getDate() - now.getDay());
    const list = DAYS.map((n, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return { n, w: days[ymd(d)] || 0, today: i === now.getDay(), future: d > now && i !== now.getDay() }; });
    const total = list.reduce((a, x) => a + x.w, 0), max = Math.max(...list.map(x => x.w), 1);
    const any = Object.keys(days).length > 0 || hasDocs;
    $('#phWeek').classList.toggle('hidden', !total);
    $('#phFirst').classList.toggle('hidden', any);
    if (!total) return;
    $('#wkWords').textContent = `${fmtN.format(total)} ${total === 1 ? 'מילה' : 'מילים'}`;
    $('#wkSub').textContent = 'נוקדו השבוע';
    $('#wkDays').setAttribute('aria-label', list.map(x => `${x.n}: ${x.w}`).join(', '));
    $('#wkDays').innerHTML = list.map(x => {
      const s = x.w ? Math.round(9 + 13 * Math.sqrt(x.w / max)) : 6;
      return `<span class="${x.today ? 'today' : ''}${x.w ? ' on' : ''}${x.future ? ' later' : ''}"><i style="width:${s}px;height:${s}px"></i><small>${x.n}</small></span>`;
    }).join('');
  }
  const ago = t => {
    const m = (Date.now() - t) / 60000, d = new Date(t), today = new Date();
    if (m < 2) return 'עכשיו';
    if (m < 60) return `לפני ${Math.round(m)} דקות`;
    if (m < 120) return 'לפני שעה';
    if (d.toDateString() === today.toDateString()) return `היום, ${d.toLocaleTimeString('he', { hour: '2-digit', minute: '2-digit' })}`;
    const y = new Date(today); y.setDate(today.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'אתמול';
    if (Date.now() - t < 6 * 864e5) return 'יום ' + d.toLocaleDateString('he', { weekday: 'long' }).replace(/^יום\s*/, '');
    return d.toLocaleDateString('he', { day: 'numeric', month: 'short' });
  };
  /* the recent documents as pages: the picture of the first page, or the first words of a text */
  /* the first words of a text, from the saved words themselves when an older save kept none */
  const firstWords = d => d.snippet || (d.fields || []).map(f => (f.tokens || []).map(t => t.rep ?? t.v).join('')).join('\n').slice(0, 220) || d.label || '';
  function cards(docs){
    const box = $('#phCards');
    hasDocs = docs.length > 0 || !!S.fields.length; week();
    $('#phRec').classList.toggle('hidden', !docs.length);
    if (!docs.length){ box.innerHTML = ''; return; }
    const KINDS = { text: 'טקסט', docx: 'Word' };
    box.innerHTML = docs.slice(0, 8).map(d => {
      const face = d.thumb ? `<img src="${d.thumb}" alt="">` : d.kind === 'pdf' ? '<span class="pc-wait"></span>' : `<span class="pc-txt">${esc(firstWords(d).slice(0, 200))}</span>`;
      const badge = d.op === 'remove' ? '<em class="pc-b">בלי ניקוד</em>' : d.left ? `<em class="pc-b warn">${d.left} לבדיקה</em>` : '<em class="pc-b">מוכן</em>';
      return `<button class="pc" data-open="${d.id}"><span class="pc-page">${face}${badge}</span><b>${esc(d.label)}</b><small>${KINDS[d.kind] || (d.isImg ? 'תמונה' : 'PDF')} · ${ago(d.savedAt)}</small></button>`;
    }).join('');
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openSaved(b.dataset.open));
    fillThumbs(docs.slice(0, 8).filter(d => d.kind === 'pdf' && !d.thumb));
  }
  /* pictures for older pages, one at a time, behind the scenes */
  async function fillThumbs(list){
    if (making || !list.length) return;
    making = true;
    for (const d of list){
      try {
        const url = await thumbOf(d.id);
        const face = url && $(`#phCards [data-open="${d.id}"] .pc-wait`);
        if (face) face.outerHTML = `<img src="${url}" alt="">`;
      } catch (e){ console.warn('thumb', e); }
    }
    making = false;
  }
  function paint(){ week(); }
  /* adding or removing nikud: the same home, other words */
  document.querySelectorAll('.ph-op button').forEach(b => b.onclick = () => { HOME_OP = b.dataset.op; show('vUpload'); });
  function syncDark(){ $('#darkSw').checked = isDark(); }
  $('#darkSw').onchange = () => { if ($('#darkSw').checked !== isDark()) document.querySelector('.theme-btn').click(); };
  syncDark();
  return { cards, paint, syncDark };
})();
self.Home = Home;
/* the home is painted whenever it is shown */
{
  const was = paintResume;
  paintResume = function(){ was(); Home.paint(); };
}

/* a new screen never opens under a sheet that was left open */
{
  const was = show;
  show = function(view, opts){ closeText('nav'); closeRecent('nav'); Sheet.hide(true, 'nav'); return was(view, opts); };
}

/* ---------- the bar ---------- */
const fromHome = fn => () => { closeText('nav'); closeRecent('nav'); Sheet.hide(true, 'nav'); fn(); };
/* on the phone: a picture in the middle, and a file. On the computer: a file in the middle, and the other tool */
$('#dkCam').onclick = fromHome(() => (isPhone() ? $('#fileCam') : $('#file')).click());
$('#dkFile').onclick = fromHome(() => { if (isPhone()) $('#file').click(); else { HOME_OP = HOME_OP === 'remove' ? 'add' : 'remove'; show('vUpload'); } });
{
  const paint = () => {
    $('#dkCam').setAttribute('aria-label', isPhone() ? 'צילום דף' : 'פתיחת קובץ');
    $('#dkCam').title = isPhone() ? '' : 'פתיחת קובץ (Ctrl+O)';
  };
  paint(); matchMedia('(max-width:760px)').addEventListener?.('change', paint);
}
/* the other tool's name follows the one on screen */
{
  const was = paintOp;
  paintOp = function(op){ was(op); $('#dkOpT').textContent = op === 'remove' ? 'הוספת ניקוד' : 'הסרת ניקוד'; $('#dkFile').querySelector('.desk use').setAttribute('href', op === 'remove' ? '#i-nikud' : '#i-eraser'); };
  paintOp.call(null, document.body.dataset.op || 'add');
}
/* on the computer, Ctrl+O opens a file from the home */
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o' && document.body.dataset.view === 'vUpload' && !Sheet.open){ e.preventDefault(); $('#file').click(); }
});
$('#dkText').onclick = fromHome(() => { if (document.body.dataset.view !== 'vUpload') show('vUpload'); openText(); });
$('#dkDict').onclick = fromHome(() => { loadDict(); show('vDict'); });
$('#dkSet').onclick = () => { closeText('nav'); closeRecent('nav'); Sheet.show('setSheet'); };
$('#phRecAll').onclick = openRecent;
$('#setRecent').onclick = () => { show('vUpload'); openRecent(); };
$('#camGo').onclick = () => { Sheet.hide(true); $('#fileCam').click(); };

/* the spelling is one setting, also on the phone's settings sheet */
{
  const sync = () => document.querySelectorAll('#spellApp button').forEach(b => b.classList.toggle('on', b.dataset.v === SPELL));
  document.querySelectorAll('#spellApp button').forEach(b => b.addEventListener('click', () => { if (SPELL !== b.dataset.v) document.querySelector(`#spellHome [data-v="${b.dataset.v}"]`).click(); sync(); }));
  document.querySelectorAll('#spellHome button, #spellSeg button').forEach(b => b.addEventListener('click', sync));
  sync();
}

/* every shared page carries one quiet line back to the app: how people find it */
const APP_URL = 'https://nekuda-gamma.vercel.app/';
const SHARE_TEXT = 'נוקד בחינם בנקודה: ' + APP_URL + '?utm_source=share';
$('#setShare').onclick = async () => {
  const data = { title: 'נקודה', text: 'נקודה מנקדת דפי עבודה, תמונות וטקסט, באותו עיצוב בדיוק. חינם ובלי הרשמה.', url: APP_URL + '?utm_source=invite' };
  track('act', { v: 'share_app' });
  try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(data.url); toast('הקישור הועתק'); } catch { toast(data.url); }
};

/* ---------- the done screen: what the document is for now ---------- */
const Done = (() => {
  let file = null, url = null;
  const canShare = f => { try { return !!navigator.canShare && navigator.canShare({ files: [f] }); } catch { return false; } };
  async function preview(){
    const box = $('#dnPrev');
    if (url){ URL.revokeObjectURL(url); url = null; }
    if (S.kind === 'pdf'){
      try {
        if (S.dirty || !S.rendered) await doRender();
        url = URL.createObjectURL(new Blob([await call('page', { page: 0, dpi: 72, out: true })], { type: 'image/png' }));
        box.innerHTML = `<img src="${url}" alt="">`;
      } catch { box.innerHTML = ''; }
    } else box.innerHTML = `<span class="pc-txt">${esc(fullText().slice(0, 400))}</span>`;
  }
  async function open(){
    if (!S.fields.length) return;
    closePop();
    const words = wordCount(), fixed = editsCount();
    $('#dnT').textContent = RM() ? 'הניקוד הוסר' : 'הדף מוכן';
    $('#dnS').textContent = RM() ? `${words} מילים, בלי ניקוד. העיצוב נשאר כמו במקור.`
      : `${words} מילים נוקדו${fixed === 1 ? ', אחת תוקנה ביד' : fixed ? `, ${fixed} תוקנו ביד` : ''}. ${S.kind === 'text' ? 'אפשר להעתיק או לשמור כקובץ.' : 'העיצוב נשאר כמו במקור.'}`;
    $('#dnShare').disabled = $('#dnSave').disabled = false;
    $('#dnPrev').innerHTML = '';
    Sheet.show('doneSheet');
    file = null;
    preview();
    /* the file is made at once, so sharing stays inside the tap that asked for it */
    try {
      const f = await mainFile();
      file = { ...f, file: new File([f.blob], f.name, { type: f.blob.type }) };
      $('#dnShare').classList.toggle('hidden', !canShare(file.file));
      $('#dnSave').classList.toggle('primary', !canShare(file.file));
    } catch (e){ toast('הקובץ לא נוצר. ' + sayError(e)); }
  }
  async function ready(){ if (!file){ try { const f = await mainFile(); file = { ...f, file: new File([f.blob], f.name, { type: f.blob.type }) }; } catch (e){ toast('הקובץ לא נוצר. ' + sayError(e)); return null; } } return file; }
  $('#dnShare').onclick = async () => {
    const f = await ready(); if (!f) return;
    try {
      await navigator.share({ files: [f.file], title: f.name, text: SHARE_TEXT });
      dlDone('share'); Install.nudge();
    } catch (e){ if (e.name !== 'AbortError') toast('השיתוף לא הצליח. אפשר לשמור את הקובץ במקום'); }
  };
  $('#dnSave').onclick = async () => {
    const f = await ready(); if (!f) return;
    save(f.blob, f.name); dlDone(f.fmt); toast('הקובץ נשמר בטלפון'); Install.nudge();
  };
  $('#dnCopy').onclick = () => $('#copyBtn').click();
  /* finished: the document is kept and waits among the recent ones, and the home is ready for the next */
  $('#dnNew').onclick = async () => {
    await saveDoc();
    if (!S.savedOk && editsCount() && !await ask('לסגור את המסמך?', 'התיקונים שעשיתם יימחקו. כדי לשמור אותם, שמרו או שתפו קודם את הקובץ.', 'סגירה בלי לשמור')) return;
    track('act', { v: 'done_new' });
    HOME_OP = 'add'; show('vUpload'); closeDoc();
  };
  $('#dnMore').onclick = e => { e.stopPropagation(); Sheet.hide(true); openMenu($('#exMenu'), $('#exBtn')); };
  /* a change to the document makes a new file */
  const was = markDirty;
  markDirty = function(){ file = null; return was(); };
  return { open };
})();
self.Done = Done;

/* ---------- a sample page: the whole idea in one tap, without looking for a file ---------- */
async function openSample(){
  track('act', { v: 'sample' });
  try {
    const r = await fetch('/app/sample.pdf');
    if (!r.ok) throw new Error(r.status);
    const f = new File([await r.blob()], 'דף לדוגמה.pdf', { type: 'application/pdf' });
    HOME_OP = 'add'; pick([f]);
  } catch { toast('הדף לדוגמה לא נטען. בדקו את החיבור ונסו שוב'); }
}
$('#sampleGo').onclick = openSample;

/* ---------- the first visit: three screens, once ---------- */
const Intro = (() => {
  const track_ = $('#introTrack'), slides = [...track_.children];
  /* the screen in view, by where it stands: right to left scrolling is counted differently by different browsers */
  const at = () => { const box = track_.getBoundingClientRect(); const k = slides.findIndex(x => Math.abs(x.getBoundingClientRect().left - box.left) < box.width / 2); return k < 0 ? 0 : k; };
  function paint(){
    const k = at(), last = k === slides.length - 1;
    document.querySelectorAll('#introDots i').forEach((d, i) => d.classList.toggle('on', i === k));
    $('#introNext').textContent = last ? 'נסו עם דף לדוגמה' : 'הבא';
    $('#introStart').classList.toggle('hidden', !last);
    $('#introSkip').classList.toggle('hidden', last);
  }
  const go = k => slides[k]?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  function done(){ pref.set('intro', '1'); Sheet.hide(); }
  track_.addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true });
  $('#introNext').onclick = () => { const k = at(); if (k < slides.length - 1) go(k + 1); else { done(); openSample(); } };
  $('#introStart').onclick = done;
  $('#introSkip').onclick = done;
  function maybe(){
    if (pref.get('intro', '') || !isPhone() || Install.standalone() && pref.get('instAsked', '')) return;
    DB.all('docs').then(d => { if (!d.length && !pref.get('intro', '')) { Sheet.show('introSheet'); paint(); } }).catch(() => {});
  }
  return { maybe };
})();

/* ---------- opened from a home screen shortcut ---------- */
{
  const q = new URLSearchParams(location.search), act = q.get('action');
  if (act){
    q.delete('action');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    /* a file picker needs a tap of its own, so the shortcut opens one big button for it */
    if (act === 'camera') setTimeout(() => Sheet.show('camSheet'), 150);
    else if (act === 'text') setTimeout(openText, 150);
  }
  /* the first visit meets the app first, unless it came for something specific */
  else if (document.body.dataset.view === 'vUpload' && !location.hash) setTimeout(Intro.maybe, 400);
}

/* the first paint happened before this file loaded */
if (document.body.dataset.view === "vUpload") paintResume();

/* ---------- the app shell is kept on the device ---------- */
if ('serviceWorker' in navigator && !/^(localhost|127\.|\[)/.test(location.hostname))
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(e => console.warn('service worker', e)));
