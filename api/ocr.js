// Proxy to Google Cloud Vision OCR. Body: { image: base64 JPEG } -> { pages: Vision fullTextAnnotation.pages }
// The key lives only in the GOOGLE_VISION_KEY env var; images are not stored.
const { count } = require('./_stats');
const { foreign, overLimit } = require('./_limit');
const VISION = 'https://vision.googleapis.com/v1/images:annotate';
const MAX_B64 = 4 * 1024 * 1024;   // Vercel's request body limit is 4.5MB
// per address: 60 images in 10 minutes, 15 a day, so one person cannot use up the day; the whole site: 30 a day, so even 31 full days
// (930) stay inside Vision's free tier of 1000 a month. Past a limit the site reads the page with
// Tesseract in the browser instead.
const RULES = [{ win: 600, max: 60 }, { win: 86400, max: 15 }];
const SITE_DAY = 30;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (foreign(req)) return res.status(403).json({ error: 'forbidden' });
  const key = process.env.GOOGLE_VISION_KEY;
  if (!key) return res.status(503).json({ error: 'vision not configured' });
  const image = req.body && req.body.image;
  if (typeof image !== 'string' || !image.length || image.length > MAX_B64) {
    return res.status(400).json({ error: 'bad request' });
  }
  if (await overLimit(req, 'ocr', 1, RULES, SITE_DAY)) {
    return res.status(429).json({ error: 'הגעת למגבלת זיהוי הטקסט, נסה שוב בעוד כמה דקות' });
  }
  try {
    const r = await fetch(VISION + '?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [{
        image: { content: image },
        features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
        imageContext: { languageHints: ['he'] },
      }] }),
    });
    const data = await r.json();
    const out = data.responses && data.responses[0];
    if (!r.ok || !out || out.error) throw new Error((out && out.error && out.error.message) || 'Vision ' + r.status);
    console.log('vision ok', image.length, 'bytes b64');
    await count({ 'srv:ocr': 1 });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ pages: (out.fullTextAnnotation && out.fullTextAnnotation.pages) || [] });
  } catch (e) {
    console.error('vision failed:', e.message);
    await count({ 'srv:ocr_fail': 1 });
    res.status(502).json({ error: 'שירות זיהוי הטקסט של Google לא זמין כרגע' });
  }
};
