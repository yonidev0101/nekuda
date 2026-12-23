/* After a picture, before the work: crop to the page, turn it, add more pages, as in a scanner app.
   Only on the phone and only for pictures. A page that was not cropped or turned goes on untouched,
   at its own quality; a changed one is drawn again at full size. */
const Shot = (() => {
  const IMG = /\.(jpe?g|png|webp|bmp|tiff?|heic|heif)$/i;
  const isImg = f => IMG.test(f.name) || /^image\//.test(f.type);
  const cv = $('#shotCv'), crop = $('#shotCrop'), stage = $('#shotStage');
  let pages = [], at = 0, fromCam = false;

  const wants = files => isPhone() && files.length > 0 && files.every(isImg);
  async function load(f){
    const bm = await createImageBitmap(f);   // follows the photo's own orientation
    return { file: f, bm, rot: 0, crop: [0, 0, 1, 1], url: URL.createObjectURL(f) };
  }
  async function open(files, cam){
    fromCam = !!cam;
    try { pages = await Promise.all(files.map(load)); }
    catch { start(files); return; }   // a picture the browser cannot draw goes straight on
    at = 0; Sheet.show('shotSheet'); strip(); draw();
  }
  const dims = p => p.rot % 180 ? [p.bm.height, p.bm.width] : [p.bm.width, p.bm.height];
  /* the page as it will be, fitted to the screen, with the crop frame over it */
  function draw(){
    const p = pages[at]; if (!p) return;
    const [W, H] = dims(p), box = stage.getBoundingClientRect(), pad = 24;
    const s = Math.min((box.width - pad * 2) / W, (box.height - pad * 2) / H), dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(W * s * dpr); cv.height = Math.round(H * s * dpr);
    cv.style.width = Math.round(W * s) + 'px'; cv.style.height = Math.round(H * s) + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    g.translate(W / 2, H / 2); g.rotate(p.rot * Math.PI / 180); g.drawImage(p.bm, -p.bm.width / 2, -p.bm.height / 2);
    frame();
    $('#shotT').textContent = pages.length > 1 ? `דף ${at + 1} מתוך ${pages.length}` : 'הכנת הצילום';
    $('#shotGo').textContent = pages.length > 1 ? `המשך עם ${pages.length} דפים` : 'המשך';
  }
  function frame(){
    const p = pages[at], c = cv.getBoundingClientRect(), b = stage.getBoundingClientRect(), [x0, y0, x1, y1] = p.crop;
    Object.assign(crop.style, { left: (c.left - b.left + x0 * c.width) + 'px', top: (c.top - b.top + y0 * c.height) + 'px', width: ((x1 - x0) * c.width) + 'px', height: ((y1 - y0) * c.height) + 'px' });
    $('#shotFull').disabled = x0 === 0 && y0 === 0 && x1 === 1 && y1 === 1;
  }
  function strip(){
    $('#shotPages').innerHTML = pages.map((p, k) => `<button class="sp${k === at ? ' on' : ''}" data-k="${k}" aria-label="דף ${k + 1}"><img src="${p.url}" alt="" style="transform:rotate(${p.rot}deg)"><i>${k + 1}</i></button>`).join('')
      + '<button class="sp add" id="shotAdd" aria-label="צילום דף נוסף"><svg class="ic"><use href="#i-plus"/></svg><span>עוד דף</span></button>';
    $('#shotPages').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { at = +b.dataset.k; draw(); strip(); });
    $('#shotAdd').onclick = () => (fromCam ? $('#shotMoreCam') : $('#shotMore')).click();
    $('#shotDel').disabled = false;
  }

  /* the corners follow the finger; the frame never gets smaller than a tenth of the page */
  let drag = null;
  crop.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-c]'); if (!h) return;
    e.preventDefault(); drag = +h.dataset.c; crop.setPointerCapture(e.pointerId);
  });
  crop.addEventListener('pointermove', e => {
    if (drag === null) return;
    const c = cv.getBoundingClientRect(), p = pages[at];
    const nx = Math.max(0, Math.min(1, (e.clientX - c.left) / c.width)), ny = Math.max(0, Math.min(1, (e.clientY - c.top) / c.height));
    const k = p.crop, min = .1;
    if (drag === 0 || drag === 2) k[0] = Math.min(nx, k[2] - min); else k[2] = Math.max(nx, k[0] + min);
    if (drag === 0 || drag === 1) k[1] = Math.min(ny, k[3] - min); else k[3] = Math.max(ny, k[1] + min);
    frame();
  });
  const up = () => { drag = null; };
  crop.addEventListener('pointerup', up); crop.addEventListener('pointercancel', up);

  $('#shotRot').onclick = () => { const p = pages[at]; p.rot = (p.rot + 90) % 360; p.crop = [0, 0, 1, 1]; draw(); strip(); };
  $('#shotFull').onclick = () => { pages[at].crop = [0, 0, 1, 1]; frame(); };
  $('#shotDel').onclick = () => {
    const p = pages.splice(at, 1)[0]; URL.revokeObjectURL(p.url); p.bm.close?.();
    if (!pages.length){ close(); return; }
    at = Math.min(at, pages.length - 1); strip(); draw();
  };
  const more = async e => {
    const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
    try { const ps = await Promise.all(fs.filter(isImg).map(load)); pages.push(...ps); at = pages.length - 1; strip(); draw(); } catch { toast('התמונה לא נפתחה'); }
  };
  $('#shotMore').onchange = more; $('#shotMoreCam').onchange = more;
  /* the page and its frame are drawn again whenever the room for them changes: the strip of pages appearing, a turned phone */
new ResizeObserver(() => { if (Sheet.open === 'shotSheet') draw(); }).observe(stage);

  /* how: 'nav' when processing follows, so closing does not step back in the history under the new screen */
  function close(how){
    for (const p of pages){ URL.revokeObjectURL(p.url); p.bm.close?.(); }
    pages = []; Sheet.hide(false, how);
  }
  $('#shotX').onclick = () => close();

  /* the pages, in the order shown, named so that order holds */
  async function render(p, n, many){
    const base = p.file.name.replace(/\.[^.]+$/, '') || 'צילום';
    const name = many ? `${base}_${String(n + 1).padStart(2, '0')}.jpg` : p.file.name;
    /* a format the engine reads goes on as it is; any other (HEIC from an iPhone) is drawn again as JPEG */
    const [x0, y0, x1, y1] = p.crop, same = !p.rot && x0 === 0 && y0 === 0 && x1 === 1 && y1 === 1 && /.(jpe?g|png|webp|bmp|tiff?)$/i.test(p.file.name);
    if (same) return many ? new File([p.file], name.replace(/\.jpg$/, '.' + (p.file.name.split('.').pop() || 'jpg')), { type: p.file.type }) : p.file;
    const [W, H] = dims(p), cx = Math.round(x0 * W), cy = Math.round(y0 * H), cw = Math.round((x1 - x0) * W), ch = Math.round((y1 - y0) * H);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);
    g.translate(-cx, -cy); g.translate(W / 2, H / 2); g.rotate(p.rot * Math.PI / 180); g.drawImage(p.bm, -p.bm.width / 2, -p.bm.height / 2);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', .92));
    return new File([blob], name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  }
  $('#shotGo').onclick = async () => {
    const btn = $('#shotGo'); btn.disabled = true;
    try {
      const many = pages.length > 1, files = [];
      for (let n = 0; n < pages.length; n++) files.push(await render(pages[n], n, many));
      track('act', { v: 'shot_go' });
      close('nav'); start(files, 'auto', { isImg: true });
    } catch (e){ console.error(e); toast('הצילום לא הוכן. נסו שוב'); }
    btn.disabled = false;
  };
  return { wants, open };
})();
self.Shot = Shot;
