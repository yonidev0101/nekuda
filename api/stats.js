// Numbers for the private dashboard at /stats. Needs the STATS_KEY password.
const crypto = require('crypto');
const { ready, redis, today, sha, clientIp } = require('./_stats');

const GROUPS = ['u', 'start', 'ready', 'dl'];
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a), 'hex'), Buffer.from(sha(b), 'hex'));
const dayBack = (n) => today(new Date(Date.now() - n * 86400000));
const hash = flat => { const o = {}; for (let i = 0; i + 1 < (flat || []).length; i += 2) o[flat[i]] = +flat[i + 1]; return o; };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  const key = process.env.STATS_KEY;
  if (!key || !ready()) return res.status(503).json({ error: 'not configured' });

  const tries = 'try:' + sha(clientIp(req)).slice(0, 16);
  const given = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!same(given, key)) {
    const [n] = await redis([['INCR', tries], ['EXPIRE', tries, '3600']]);
    return res.status(n > 10 ? 429 : 401).json({ error: 'wrong key' });
  }
  const [locked] = await redis([['GET', tries]]);
  if (+locked > 10) return res.status(429).json({ error: 'too many tries' });

  /* the visits, newest first, each with its story */
  if (req.query.view === 'visits') {
    const before = Number(req.query.before) > 0 ? '(' + Math.floor(Number(req.query.before)) : '+inf';
    try {
      const [flat] = await redis([['ZREVRANGEBYSCORE', 'vi', before, '-inf', 'WITHSCORES', 'LIMIT', '0', '40']]);
      const ids = [], last = [];
      for (let i = 0; i + 1 < (flat || []).length; i += 2) { ids.push(flat[i]); last.push(+flat[i + 1]); }
      const lists = ids.length ? await redis(ids.map(id => ['LRANGE', 'v:' + id, '0', '-1'])) : [];
      const visits = ids.map((id, i) => ({ id, last: last[i], steps: (lists[i] || []).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean) }))
        .filter(v => v.steps.length);
      return res.status(200).json({ visits, more: ids.length === 40 ? last[last.length - 1] : 0 });
    } catch (e) {
      console.error('stats visits:', e.message);
      return res.status(502).json({ error: 'store unavailable' });
    }
  }

  const span = [7, 30, 90].includes(+req.query.days) ? +req.query.days : 30;
  const days = Array.from({ length: span * 2 }, (_, i) => dayBack(span * 2 - 1 - i));
  const prev = days.slice(0, span), cur = days.slice(span);
  /* the calendar month, for the Google Vision bill */
  const month = today().slice(0, 7);
  const monthDays = Array.from({ length: 31 }, (_, i) => dayBack(i)).filter(d => d.startsWith(month));

  const cmds = [];
  for (const d of days) cmds.push(['HGETALL', 'd:' + d]);
  for (const d of cur) for (const g of GROUPS) cmds.push(['PFCOUNT', `${g}:${d}`]);
  for (const range of [cur, prev]) for (const g of GROUPS) cmds.push(['PFCOUNT', ...range.map(d => `${g}:${d}`)]);
  for (const d of monthDays) cmds.push(['HGET', 'd:' + d, 'srv:ocr']);

  try {
    const out = await redis(cmds);
    let at = 0;
    const hashes = out.slice(at, at += days.length).map(hash);
    const series = cur.map((d, i) => {
      const row = { d, h: hashes[span + i] };
      for (const g of GROUPS) row[g] = out[at++];
      return row;
    });
    const people = () => Object.fromEntries(GROUPS.map(g => [g, out[at++]]));
    const now = people(), before = people();
    const ocrMonth = out.slice(at).reduce((s, v) => s + (+v || 0), 0);
    res.status(200).json({ span, today: today(), series, previous: hashes.slice(0, span), people: now, peopleBefore: before, ocrMonth });
  } catch (e) {
    console.error('stats read:', e.message);
    res.status(502).json({ error: 'store unavailable' });
  }
};
