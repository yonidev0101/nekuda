/* Nekuda usage counters. Sends counts and categories, never text, file names or anything from a document.
   No cookies and no lasting ID. A visit gets a random number that lives only in this tab, so its steps can be
   told as one story; it is gone when the tab closes and never links one visit to another.
   "Came back" is one flag that stays in this browser. */
const track = (() => {
  const store = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
  const host = location.hostname;
  const preview = /^(localhost|127\.|\[)/.test(host) || /-yonidevs-projects\.vercel\.app$/.test(host);
  const optOut = navigator.globalPrivacyControl || navigator.doNotTrack === '1' || store(() => localStorage.getItem('nekuda.notrack'), null);
  const on = window.NEKUDA_TRACK ?? (!preview && !optOut);

  /* the visit: a random number and when it began, both only in this tab */
  const fresh = !store(() => sessionStorage.getItem('nekuda.sid'), null);
  const sid = store(() => sessionStorage.getItem('nekuda.sid'), null) || [...crypto.getRandomValues(new Uint8Array(10))].map(b => (b % 36).toString(36)).join('');
  const t0 = +store(() => sessionStorage.getItem('nekuda.t0'), 0) || Date.now();
  store(() => { sessionStorage.setItem('nekuda.sid', sid); sessionStorage.setItem('nekuda.t0', String(t0)); });

  function send(n, fields = {}) {
    if (!on) return;
    const body = JSON.stringify({ n, ...fields, s: sid, at: Date.now() - t0 });
    try {
      if (!navigator.sendBeacon?.('/api/t', new Blob([body], { type: 'application/json' })))
        fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    } catch {}
  }

  /* one visit per tab, however many times it reloads */
  if (fresh) {
    const ret = !!store(() => localStorage.getItem('nekuda.seen'), null);
    store(() => localStorage.setItem('nekuda.seen', '1'));
    let src = '';
    try { const r = document.referrer && new URL(document.referrer).hostname; if (r && r !== host) src = r; } catch {}
    send('visit', { src, ret, utm: new URLSearchParams(location.search).get('utm_source') || '' });
  }

  /* what was pressed, by the name the code gives the button: never its text, which can come from the document */
  const NAME = /^[a-z][a-z0-9_-]{0,30}$/i;
  let last = '', lastT = 0;
  addEventListener('click', e => {
    const b = e.target.closest?.('button, a, .w, [role=menuitem], [role=tab]');
    if (!b) return;
    let v = '';
    if (b.classList.contains('w')) v = 'word';
    else if (b.id && NAME.test(b.id)) v = b.id;
    else if (b.classList.contains('theme-btn')) v = 'theme';
    else if (b.classList.contains('rail-by') || b.classList.contains('by')) v = 'yonidev';
    else {
      const ctx = b.parentElement?.closest('[id]')?.id || '';
      const ds = b.dataset;
      const d = ds.v || ds.p || ds.t || ds.a || ds.m || (ds.n ? 'nudge' : ds.k ? 'opt' : ds.g ? 'row' : ds.open ? 'open' : ds.mk ? 'mark' : '') || (b.classList.contains('theme-btn') ? 'theme' : '');
      if (ctx && NAME.test(ctx)) v = ctx + (d && NAME.test(d) ? '.' + d : '');
    }
    if (!v) return;
    v = v.toLowerCase();
    const now = Date.now();
    if (v === last && now - lastT < 400) return;   /* a double tap is one press */
    last = v; lastT = now;
    send('click', { v });
  }, true);

  /* how long the visit lasted: told each time the tab goes to the background, the last one wins */
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send('end'); });

  /* where the code broke, as file and line: an error message can quote the document */
  addEventListener('error', e => { if (e.filename) send('err', { v: `${e.filename.split('/').pop().split('?')[0].toLowerCase()}:${e.lineno}` }); });
  addEventListener('unhandledrejection', () => send('err', { v: 'promise' }));

  send.nth = () => {
    const n = store(() => +localStorage.getItem('nekuda.docs') || 0, 0) + 1;
    store(() => localStorage.setItem('nekuda.docs', String(n)));
    return n;
  };
  return send;
})();
