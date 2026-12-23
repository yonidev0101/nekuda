// Proxy to Dicta Nakdan. Body: { texts: string[] } -> { results: DictaToken[][] }
const { count } = require('./_stats');
const { foreign, overLimit } = require('./_limit');
const DICTA = 'https://nakdan-2-0.loadbalancer.dicta.org.il/api';
const MAX_TEXTS = 12;
const MAX_CHARS = 6000;
// per address: 4000 pieces of text in 10 minutes, about a 400-page document.
// Teachers in one school often share an address, so it stays generous.
const RULES = [{ win: 600, max: 4000 }];

async function nakdan(text) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(DICTA, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'nakdan', data: text, genre: 'modern', addmorph: true,
          keepqq: false, nodageshdefmem: false, patachma: false, keepnikud: true,
        }),
      });
      if (!r.ok) throw new Error('Dicta ' + r.status);
      const data = await r.json();
      return Array.isArray(data) ? data : (data.data || data.results || []);
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise(res => setTimeout(res, 800 * (attempt + 1)));
    }
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (foreign(req)) return res.status(403).json({ error: 'forbidden' });
  const texts = req.body && req.body.texts;
  if (!Array.isArray(texts) || !texts.length || texts.length > MAX_TEXTS
      || texts.some(t => typeof t !== 'string' || t.length > MAX_CHARS)) {
    return res.status(400).json({ error: 'bad request' });
  }
  if (await overLimit(req, 'nik', texts.length, RULES)) {
    return res.status(429).json({ error: 'הגעת למגבלת הניקוד, נסה שוב בעוד כמה דקות' });
  }
  try {
    const results = [];
    // a few at a time, to be gentle with the free Dicta service
    for (let i = 0; i < texts.length; i += 4) {
      results.push(...await Promise.all(texts.slice(i, i + 4).map(nakdan)));
    }
    await count({ 'srv:nik': texts.length });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ results });
  } catch (e) {
    await count({ 'srv:nik_fail': 1 });
    res.status(502).json({ error: 'שירות הניקוד של דיקטה לא זמין כרגע' });
  }
};
