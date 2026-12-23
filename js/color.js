/* The color picker for marks and text on the picture.
   First the picture's own colors (so the nikud can match the letters exactly), then the recent ones,
   a clean palette, and any color by hue and tone. A swatch applies at once and closes; the sliders
   apply live while the picker stays open, so the result is seen on the page as it changes.
   It opens as a sheet without dimming, to keep the picture in view. */
const ColorPick = (() => {
  const PALETTE = ['#111111', '#ffffff', '#6c6c71', '#d32f2f', '#ef6c00', '#ffb71b', '#2e7d32', '#00897b', '#1565c0', '#3949ab', '#7b1fa2', '#c2185b'];
  const NAMES = { '#111111': 'שחור', '#ffffff': 'לבן', '#6c6c71': 'אפור', '#d32f2f': 'אדום', '#ef6c00': 'כתום', '#ffb71b': 'צהוב', '#2e7d32': 'ירוק', '#00897b': 'טורקיז', '#1565c0': 'כחול', '#3949ab': 'אינדיגו', '#7b1fa2': 'סגול', '#c2185b': 'ורוד' };
  const hexOf = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const valid = h => /^#[0-9a-f]{6}$/i.test(h);
  function hsl(h, s, l){
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  }
  function toHsl([r, g, b]){
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l * 100];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s * 100, l * 100];
  }
  const recent = () => { try { return JSON.parse(pref.get('colors', '[]')).filter(valid).slice(0, 8); } catch { return []; } };
  const remember = h => { if (!valid(h)) return; pref.set('colors', JSON.stringify([h, ...recent().filter(x => x !== h)].slice(0, 8))); };

  let cur = null, opt = null, began = false;
  const swatch = (h, label, extra = '') => `<button class="sw${extra}" data-c="${h}" style="--c:${h}" aria-label="${label}" title="${label}"></button>`;
  function paint(){
    const h = cur ? hexOf(cur) : '';
    document.querySelectorAll('#colSheet .sw').forEach(b => { const on = b.dataset.c === h || (b.dataset.c === 'auto' && !opt.custom); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('#colPrev').style.background = h || 'transparent';
    if (document.activeElement !== $('#colHex')) $('#colHex').value = h;
  }
  function apply(c, live){
    if (!began){ began = true; opt.begin?.(); }
    cur = c; opt.custom = !!c;
    opt.pick(c ? c.map(Math.round) : null);
    paint();
    if (!live){ if (c) remember(hexOf(c)); Sheet.hide(); }
  }
  /* value: the color now, [r,g,b]. picture: colors found in the picture. auto: the letters' own color, for a mark on a letter.
     begin: called once before the first change (for undo). pick(rgb or null for automatic). */
  function open(o){
    opt = { ...o, custom: !!o.custom }; began = false; cur = o.value || null;
    const seen = new Set(o.auto ? [hexOf(o.auto)] : []), pic = [];
    if (o.auto){ pic.push(swatch('auto', 'אוטומטי: הצבע של האותיות', ' auto').replace('style="--c:auto"', `style="--c:${hexOf(o.auto)}"`)); }
    for (const c of o.picture || []){ const h = hexOf(c); if (!seen.has(h) && pic.length < 7){ seen.add(h); pic.push(swatch(h, 'מהתמונה ' + h)); } }
    $('#colPic').innerHTML = pic.join('');
    $('#colPicSec').classList.toggle('hidden', !pic.length);
    const rec = recent();
    $('#colRec').innerHTML = rec.map(h => swatch(h, 'צבע אחרון ' + h)).join('');
    $('#colRecSec').classList.toggle('hidden', !rec.length);
    $('#colPal').innerHTML = PALETTE.map(h => swatch(h, NAMES[h])).join('');
    const [hh, , ll] = toHsl(cur || [255, 183, 27]);
    $('#colHue').value = Math.round(hh); $('#colTone').value = Math.round(Math.max(8, Math.min(92, ll)));
    paintTrack();
    $('#colT').textContent = o.title || 'צבע';
    paint();
    Sheet.show('colSheet', { clear: true });
  }
  function paintTrack(){ $('#colTone').style.setProperty('--h', $('#colHue').value); }
  $('#colSheet').addEventListener('click', e => {
    const b = e.target.closest('.sw'); if (!b) return;
    apply(b.dataset.c === 'auto' ? null : rgbOf(b.dataset.c), false);
  });
  const slide = () => { paintTrack(); apply(hsl(+$('#colHue').value, 80, +$('#colTone').value), true); };
  $('#colHue').addEventListener('input', slide);
  $('#colTone').addEventListener('input', slide);
  ['change'].forEach(ev => { $('#colHue').addEventListener(ev, () => cur && remember(hexOf(cur))); $('#colTone').addEventListener(ev, () => cur && remember(hexOf(cur))); });
  $('#colHex').addEventListener('input', e => {
    let h = e.target.value.trim(); if (!h.startsWith('#')) h = '#' + h;
    if (valid(h)) apply(rgbOf(h.toLowerCase()), true);
  });
  $('#colHex').addEventListener('change', () => cur && remember(hexOf(cur)));
  return { open, hexOf };
})();
