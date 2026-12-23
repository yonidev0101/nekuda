// Shared by the stats functions. Everything is a daily counter: no event log, no file content, no
// addresses. A visitor is a hash of the day, address and browser, kept only inside a HyperLogLog, so
// it can be counted and never read back, and it changes every day.
// Files that start with "_" are not deployed as endpoints.
const crypto = require('crypto');

const TTL = 400 * 86400;
const conf = () => ({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});
const ready = () => { const c = conf(); return !!(c.url && c.token); };

async function redis(cmds) {
  const c = conf();
  const r = await fetch(c.url + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).map(x => x.result);
}

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hourCycle: 'h23' });
const today = (d = new Date()) => dayFmt.format(d);
const hour = (d = new Date()) => +hourFmt.format(d);

/* counters of today: { field: amount } */
const bumps = (fields, day = today()) => Object.entries(fields).map(([k, n]) => ['HINCRBY', 'd:' + day, k, String(Math.round(n))]);

/* counting must never break the work it counts */
async function count(fields) {
  if (!ready()) return;
  try { await redis(bumps(fields)); } catch (e) { console.warn('stats:', e.message); }
}

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

module.exports = { TTL, ready, redis, today, hour, bumps, count, sha, clientIp };
