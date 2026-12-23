// Guards for the functions that call paid or free outside services (ocr, nakdan).
// A request from another site's page is refused, and each address gets a budget per time window.
// The address is kept only as a salted hash inside a counter that expires with its window.
// If the store is missing or does not answer, the request goes through: the guard must never
// break the work it guards.
const { ready, redis, sha, clientIp, today, count } = require('./_stats');

/* a browser on another site says so; scripts send nothing and are left to the budget below */
const foreign = req => { const s = req.headers['sec-fetch-site']; return !!s && s !== 'same-origin'; };

/* rules: [{ win: seconds, max }] per address; all: max per day for the whole site (optional).
   amount: how much this request spends. Returns true when the request is over a budget. */
async function overLimit(req, name, amount, rules, all) {
  if (!ready()) return false;
  const now = Math.floor(Date.now() / 1000);
  const who = sha([process.env.STATS_SALT || process.env.KV_REST_API_TOKEN || '', name, clientIp(req)].join('|'));
  const keys = rules.map(r => ({ key: `rl:${name}:${who}:${r.win}:${Math.floor(now / r.win)}`, max: r.max, ttl: r.win }));
  if (all) keys.push({ key: `rl:${name}:all:${today()}`, max: all, ttl: 86400 * 2 });
  try {
    const cmds = keys.flatMap(k => [['INCRBY', k.key, String(amount)], ['EXPIRE', k.key, String(k.ttl)]]);
    const out = await redis(cmds);
    const over = keys.some((k, i) => Number(out[i * 2]) > k.max);
    if (over) {
      /* a refused request spends nothing, so a flood from one address does not eat the site's day */
      await redis(keys.map(k => ['DECRBY', k.key, String(amount)])).catch(() => {});
      await count({ [`srv:${name}_limit`]: 1 });
    }
    return over;
  } catch (e) {
    console.warn('limit:', e.message);
    return false;
  }
}

module.exports = { foreign, overLimit };
