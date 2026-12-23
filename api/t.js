// Usage counters from the site. Only known events and known values get through, so nothing from a
// document can ever reach the store, even by mistake. Body: { n: event, ...fields, s: visit, at: ms }.
// Besides the daily counters, each visit keeps its own short story (the same checked values, in order)
// for 30 days, under a random number that lives only in that browser tab.
const { TTL, ready, redis, today, hour, bumps, sha, clientIp } = require('./_stats');

const KINDS = ['pdf', 'image', 'docx', 'text'];
const WHY = ['size', 'network', 'no_text', 'type', 'other'];
const FORMATS = ['pdf', 'image', 'word', 'copy', 'txt', 'share'];
const TOOLS = ['nik', 'word', 'text', 'area'];
const ACTS = ['editor', 'word_fix', 'word_replace', 'text_add', 'area_scan', 'area_cover', 'plain_copy', 'plain_download', 'dict_add', 'install_open', 'app_installed', 'proc_cancel', 'say', 'sample', 'share_app', 'shot_go', 'done_new'];
const PAGES = ['dict', 'plain'];
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|preview/i;
const SPOT = /^[a-z0-9.:_-]{1,40}$/;
const SID = /^[a-z0-9]{10}$/;
const SCREENS = ['home', 'home_rm', 'proc', 'edit', 'dict'];
const STORY_TTL = 30 * 86400;

const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : 0; };
const band = (n, cuts) => { for (const c of cuts) if (n <= c) return String(c); return cuts[cuts.length - 1] + '+'; };

function device(ua) {
  const dev = /ipad|tablet/i.test(ua) ? 'tablet' : /mobi|iphone|android/i.test(ua) ? 'phone' : 'desktop';
  const os = /iphone|ipad/i.test(ua) ? 'ios' : /android/i.test(ua) ? 'android' : /windows/i.test(ua) ? 'windows' : /mac os/i.test(ua) ? 'mac' : /cros/i.test(ua) ? 'chromeos' : /linux/i.test(ua) ? 'linux' : 'other';
  return { dev, os };
}

/* what one event adds to today's counters, and which group of people it puts the visitor in */
function fieldsOf(b, req, ua) {
  const f = {};
  const add = (k, n = 1) => { f[k] = (f[k] || 0) + n; };
  switch (b.n) {
    case 'visit': {
      const { dev, os } = device(ua);
      const src = String(b.src || '').toLowerCase().replace(/^www\./, '');
      const utm = String(b.utm || '').toLowerCase();
      const cc = String(req.headers['x-vercel-ip-country'] || '').toUpperCase();
      add('visit'); add(b.ret ? 'visit:ret' : 'visit:new');
      add('dev:' + dev); add('os:' + os); add('hr:' + hour());
      add('src:' + (SPOT.test(src) ? src : 'direct'));
      if (SPOT.test(utm)) add('utm:' + utm);
      add('cc:' + (/^[A-Z]{2}$/.test(cc) ? cc : '??'));
      return { f, group: 'u' };
    }
    case 'doc_start':
      if (!KINDS.includes(b.kind)) return null;
      add('doc:' + b.kind); if (b.op === 'rm') add('rm:start');
      return { f, group: 'start' };
    case 'doc_ready': {
      if (!KINDS.includes(b.kind)) return null;
      const ms = num(b.ms, 3600000), pages = num(b.pages, 5000);
      add('ready:' + b.kind); add('ms:' + b.kind, ms); add('pages', pages); if (b.op === 'rm') add('rm:ready');
      if (b.scan) add('scanned');
      add('words', num(b.words, 2000000)); add('review', num(b.review, 2000000));
      add('msb:' + band(ms / 1000, [10, 30, 60, 120]));
      add('pgb:' + band(pages, [1, 5, 20]));
      add('nth:' + band(num(b.nth, 100000), [1, 2, 5, 20]));
      return { f, group: 'ready' };
    }
    case 'doc_fail':
      if (![...KINDS, 'other'].includes(b.kind) || !WHY.includes(b.why)) return null;
      add('fail:' + b.kind); add('why:' + b.why);
      return { f };
    case 'download': {
      if (!FORMATS.includes(b.fmt)) return null;
      const fixes = num(b.fixes, 100000);
      add('dl:' + b.fmt); add('fix', fixes); if (b.op === 'rm') add('rm:dl'); add('fixw', num(b.words, 2000000)); add(fixes ? 'fixed:yes' : 'fixed:no');
      return { f, group: 'dl' };
    }
    case 'tool':
      if (!TOOLS.includes(b.v)) return null;
      add('tool:' + b.v);
      return { f };
    case 'act':
      if (!ACTS.includes(b.v)) return null;
      add('act:' + b.v);
      return { f };
    case 'page':
      if (!PAGES.includes(b.v)) return null;
      add('page:' + b.v);
      return { f };
    case 'err':
      if (!SPOT.test(String(b.v || ''))) return null;
      add('err:' + b.v);
      return { f };
    case 'click':
      if (!SPOT.test(String(b.v || ''))) return null;
      add('click:' + b.v);
      return { f };
    case 'screen':
      if (!SCREENS.includes(b.v)) return null;
      return { f };
    case 'end':
      return { f };
  }
  return null;
}

/* the line this event adds to the visit's story: only values that already passed the checks above */
function storyOf(b, ua, req) {
  const s = { n: b.n, at: num(b.at, 86400000), ts: Date.now() };
  const op = b.op === 'rm' ? { rm: 1 } : {};
  switch (b.n) {
    case 'visit': {
      const { dev, os } = device(ua);
      const src = String(b.src || '').toLowerCase().replace(/^www\./, '');
      const utm = String(b.utm || '').toLowerCase();
      const cc = String(req.headers['x-vercel-ip-country'] || '').toUpperCase();
      return { ...s, dev, os, src: SPOT.test(src) ? src : '', utm: SPOT.test(utm) ? utm : '', cc: /^[A-Z]{2}$/.test(cc) ? cc : '', ret: b.ret ? 1 : 0 };
    }
    case 'doc_start': return { ...s, kind: b.kind, ...op };
    case 'doc_ready': return { ...s, kind: b.kind, ms: num(b.ms, 3600000), pages: num(b.pages, 5000), words: num(b.words, 2000000), review: num(b.review, 2000000), scan: b.scan ? 1 : 0, ...op };
    case 'doc_fail': return { ...s, kind: b.kind, why: b.why };
    case 'download': return { ...s, fmt: b.fmt, fixes: num(b.fixes, 100000), ...op };
    case 'end': return s;
    default: return { ...s, v: b.v };
  }
}

/* a burst from one address stops at this instance; it saves the store's monthly allowance */
const seen = new Map();
function flood(id) {
  const now = Date.now(), e = seen.get(id);
  if (!e || now - e.t > 60000) { if (seen.size > 5000) seen.clear(); seen.set(id, { t: now, n: 1 }); return false; }
  return ++e.n > 120;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return res.status(403).end();
  const ua = String(req.headers['user-agent'] || '');
  if (!ready() || !ua || BOT.test(ua)) return res.status(204).end();
  let b = req.body;
  if (typeof b === 'string') try { b = JSON.parse(b); } catch { b = null; }
  if (!b || typeof b !== 'object') return res.status(400).end();

  const day = today();
  const who = sha([process.env.STATS_SALT || process.env.KV_REST_API_TOKEN || '', day, clientIp(req), ua].join('|'));
  if (flood(who)) return res.status(204).end();
  const e = fieldsOf(b, req, ua);
  if (!e) return res.status(400).end();

  const cmds = bumps(e.f, day);
  if (e.group) cmds.push(['PFADD', `${e.group}:${day}`, who]);
  if (b.n === 'visit') cmds.push(['EXPIRE', 'd:' + day, String(TTL)], ['EXPIRE', 'u:' + day, String(TTL)]);
  else if (e.group) cmds.push(['EXPIRE', `${e.group}:${day}`, String(TTL)]);
  if (SID.test(String(b.s || ''))) {
    const key = 'v:' + b.s, now = Date.now();
    cmds.push(['RPUSH', key, JSON.stringify(storyOf(b, ua, req))], ['LTRIM', key, '0', '599'], ['EXPIRE', key, String(STORY_TTL)], ['ZADD', 'vi', String(now), b.s]);
    if (b.n === 'visit') cmds.push(['ZREMRANGEBYSCORE', 'vi', '-inf', String(now - STORY_TTL * 1000)]);
  }
  try { await redis(cmds); } catch (err) { console.warn('stats:', err.message); }
  res.status(204).end();
};
