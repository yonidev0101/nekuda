/* Nekuda engine: PyMuPDF running in Pyodide, inside a Web Worker. */
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/';
const WHEEL = 'https://files.pythonhosted.org/packages/58/8c/d897dcd32a25b58186c968b15ce4324ca029e9d96460de12325314e390be/pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl';
const FONTS = {
  'heebo-400.ttf': 'https://cdn.jsdelivr.net/npm/@expo-google-fonts/heebo@0.4.2/400Regular/Heebo_400Regular.ttf',
  'heebo-700.ttf': 'https://cdn.jsdelivr.net/npm/@expo-google-fonts/heebo@0.4.2/700Bold/Heebo_700Bold.ttf',
  'alef-400.ttf': 'https://cdn.jsdelivr.net/npm/@expo-google-fonts/alef@0.4.1/400Regular/Alef_400Regular.ttf',
};
const VERSION = '19';

importScripts(PYODIDE + 'pyodide.js');

let py, core, orig = null, out = null, plain = null;   // plain: the file of the 'remove nikud' page

const ready = (async () => {
  py = await loadPyodide({ indexURL: PYODIDE });
  await py.loadPackage(WHEEL);
  py.FS.mkdirTree('/fonts'); py.FS.mkdirTree('/app');
  const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
  await Promise.all([
    ...Object.entries(FONTS).map(async ([n, u]) => py.FS.writeFile('/fonts/' + n, await get(u))),
    ...['extract.py', 'generic.py', 'core_web.py'].map(async n =>
      py.FS.writeFile('/app/' + n, await get(`py/${n}?v=${VERSION}`))),
  ]);
  py.runPython("import sys; sys.path.insert(0, '/app'); import core_web");
  core = py.globals.get('core_web');
})();

self.onmessage = async ({ data: { id, cmd, args } }) => {
  try {
    /* the page starts a new engine when this one could not load */
    try { await ready; } catch (e) { throw new Error('ENGINE: ' + (e && e.message || e)); }
    let result, transfer = [];
    if (cmd === 'ping') result = true;
    else if (cmd === 'analyze') {
      orig = new Uint8Array(args.pdf); out = null;
      result = JSON.parse(core.js_analyze(orig, args.mode || 'auto'));
    } else if (cmd === 'imageToPdf') {
      const pdf = core.js_image_to_pdf(new Uint8Array(args.img), args.ext);
      result = pdf.buffer; transfer = [result];
    } else if (cmd === 'load') {
      orig = new Uint8Array(args.pdf); out = null; result = true;
    } else if (cmd === 'docxFields') {
      result = JSON.parse(core.js_docx_fields(new Uint8Array(args.docx)));
    } else if (cmd === 'docxRender') {
      const d = core.js_docx_render(new Uint8Array(args.docx), JSON.stringify(args.fields));
      result = d.buffer; transfer = [result];
    } else if (cmd === 'textDocx') {
      const d = core.js_text_docx(args.text);
      result = d.buffer; transfer = [result];
    } else if (cmd === 'mergePdfs') {
      const pdf = core.js_merge_pdfs(args.pdfs.map(b => new Uint8Array(b)));
      result = pdf.buffer; transfer = [result];
    } else if (cmd === 'prepareScan') {
      result = JSON.parse(core.js_prepare_scan(orig, JSON.stringify(args.pages)));
    } else if (cmd === 'render') {
      const r = core.js_render(orig, JSON.stringify(args.fields), JSON.stringify(args.opts));
      out = r[0]; result = { overflow: JSON.parse(r[1]) };
    } else if (cmd === 'plainText') {
      plain = new Uint8Array(args.pdf);
      result = JSON.parse(core.js_plain_text(plain));
    } else if (cmd === 'docxText') {
      result = core.js_docx_text(new Uint8Array(args.docx));
    } else if (cmd === 'page') {
      const png = core.js_page_png(args.plain ? plain : args.out && out ? out : orig, args.page, args.dpi);
      result = png.buffer; transfer = [result];
    } else if (cmd === 'thumb') {
      /* the first page of a saved document, without touching the one that is open */
      const png = core.js_page_png(new Uint8Array(args.pdf), 0, args.dpi || 40);
      result = png.buffer; transfer = [result];
    } else if (cmd === 'download') {
      const copy = out.slice(); result = copy.buffer; transfer = [result];
    } else throw new Error('unknown command ' + cmd);
    self.postMessage({ id, ok: true, result }, transfer);
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && e.message || e) });
  }
};
