const crypto = require('node:crypto');
const dns = require('node:dns');
const https = require('node:https');
const net = require('node:net');

// ---------- access control (fails closed) ----------
const fails = new Map(); // best-effort per-instance limiter for wrong codes
const WINDOW = 10 * 60 * 1000, MAX_FAILS = 10;
function clientIp(req) { return String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown').split(',')[0].trim(); }

const tokenCache = new Map(); const userHits = new Map();
const USER_WINDOW = 10 * 60 * 1000, USER_MAX = 240; // per signed-in user, best effort per instance
function userLimited(uid) {
  const now = Date.now(); const arr = (userHits.get(uid) || []).filter((t) => now - t < USER_WINDOW); arr.push(now); userHits.set(uid, arr);
  if (userHits.size > 5000) userHits.clear();
  return arr.length > USER_MAX;
}
// Returns { ok, uid }. Any signed-in user with a confirmed email is allowed when ALLOW_ANY_GOOGLE_USER=1,
// otherwise only emails listed in ALLOWED_EMAILS.
async function supabaseUser(req, opts = {}) {
  const url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY;
  const open = !!opts.anyUser || process.env.ALLOW_ANY_GOOGLE_USER === '1';
  const allow = String(process.env.ALLOWED_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const tok = String(req.headers['x-atlas-token'] || '');
  if (!url || !anon || !tok || (!open && !allow.length) || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) return { ok: false };
  const key = (open ? 'o:' : 'c:') + crypto.createHash('sha256').update(tok).digest('hex'); const c = tokenCache.get(key);
  if (c && c.exp > Date.now()) return c.v;
  let v = { ok: false };
  try {
    const r = await fetch(url + '/auth/v1/user', { headers: { apikey: anon, Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const u = await r.json(); const email = String(u.email || '').toLowerCase();
      if (email && u.id && (u.email_confirmed_at || u.confirmed_at) && (open || allow.includes(email))) v = { ok: true, uid: u.id };
    }
  } catch { /* treat as not allowed */ }
  tokenCache.set(key, { v, exp: Date.now() + 60000 }); if (tokenCache.size > 500) tokenCache.clear();
  return v;
}

async function checkAccess(req, res) {
  const su = await supabaseUser(req);
  if (su.ok) {
    if (userLimited(su.uid)) { res.status(429).json({ error: 'You are sending requests too quickly. Please slow down.' }); return false; }
    return true;
  }
  const code = process.env.ATLAS_ACCESS_CODE;
  if (!code) { res.status(503).json({ error: 'Server is not configured: set ATLAS_ACCESS_CODE.' }); return false; }
  const ip = clientIp(req); const now = Date.now();
  const rec = fails.get(ip);
  if (rec && now - rec.first < WINDOW && rec.n >= MAX_FAILS) { res.status(429).json({ error: 'Too many wrong access codes. Try again later.' }); return false; }
  const given = String(req.headers['x-atlas-code'] || '');
  const a = crypto.createHash('sha256').update(given).digest(); const b = crypto.createHash('sha256').update(code).digest();
  if (crypto.timingSafeEqual(a, b)) { fails.delete(ip); return true; }
  const r = rec && now - rec.first < WINDOW ? rec : { first: now, n: 0 }; r.n += 1; fails.set(ip, r);
  if (fails.size > 5000) fails.clear();
  await new Promise((ok) => setTimeout(ok, 400)); // slow down guessing
  res.status(401).json({ error: 'Invalid or missing access code.' });
  return false;
}

// ---------- SSRF guard ----------
function isPrivateIPv4(ip) {
  const p = ip.split('.').map(Number);
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 192 && p[1] === 0 && p[2] === 0) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19)) || p[0] >= 224;
}
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  const l = ip.toLowerCase();
  if (l === '::1' || l === '::') return true;
  if (l.startsWith('::ffff:')) { const v4 = l.slice(7); return net.isIPv4(v4) ? isPrivateIPv4(v4) : true; }
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(l);
}
const BLOCKED_PORTS = new Set([1433, 2375, 2376, 3306, 3389, 5432, 5900, 6379, 9200, 11211, 27017]);
function portAllowed(u) { const p = Number(u.port || 443); return p === 443 || (p >= 1024 && !BLOCKED_PORTS.has(p)); }

// Early validation (scheme, literal IPs, names, port, one DNS check for a clear error message).
async function assertPublicHttps(urlStr) {
  let u;
  try { u = new URL(urlStr); } catch { throw new Error('Endpoint is not a valid URL.'); }
  if (u.protocol !== 'https:') throw new Error('Endpoint must start with https://');
  if (u.username || u.password) throw new Error('Credentials in the URL are not allowed.');
  if (!portAllowed(u)) throw new Error('That port is not allowed.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Private or local endpoints are not allowed.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.promises.lookup(host, { all: true }).catch(() => { throw new Error('Could not resolve endpoint host.'); });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('Private or local endpoints are not allowed.');
  return u;
}

// DNS-pinned request: the address that is connected to is the one that was validated (no rebinding window).
function guardedLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (addrs.some((a) => isPrivateIp(a.address))) return cb(new Error('Private or local endpoints are not allowed.'));
    if (options && options.all) return cb(null, addrs);
    return cb(null, addrs[0].address, addrs[0].family);
  });
}
function safeFetch(urlStr, { method = 'POST', headers = {}, body = '', timeoutMs = 25000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request({
      hostname: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || 443, path: u.pathname + u.search, method,
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, lookup: guardedLookup, timeout: timeoutMs,
    }, (res) => {
      const chunks = []; let size = 0;
      res.on('data', (d) => { size += d.length; if (size > 2e6) { req.destroy(new Error('Response too large.')); return; } chunks.push(d); });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: async () => text,
          headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return Array.isArray(v) ? v[0] : (v ?? null); } } });
      });
    });
    req.on('timeout', () => req.destroy(new Error('Request timed out.')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

module.exports = { checkAccess, assertPublicHttps, safeFetch, supabaseUser };
