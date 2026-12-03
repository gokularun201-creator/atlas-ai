const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const net = require('node:net');

// Optional shared secret. Set ATLAS_ACCESS_CODE in Vercel so only you can use the API routes.
function checkAccess(req, res) {
  const code = process.env.ATLAS_ACCESS_CODE;
  if (!code) return true;
  const given = String(req.headers['x-atlas-code'] || '');
  const a = Buffer.from(given);
  const b = Buffer.from(code);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  res.status(401).json({ error: 'Invalid or missing access code.' });
  return false;
}

function isPrivateIPv4(ip) {
  const p = ip.split('.').map(Number);
  return (
    p[0] === 0 || p[0] === 10 || p[0] === 127 ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    p[0] >= 224
  );
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  const l = ip.toLowerCase();
  if (l === '::1' || l === '::') return true;
  if (l.startsWith('::ffff:')) {
    const v4 = l.slice(7);
    return net.isIPv4(v4) ? isPrivateIPv4(v4) : true;
  }
  return /^(fc|fd|fe8|fe9|fea|feb)/.test(l);
}

// Only public https endpoints may be called (blocks SSRF into private networks).
async function assertPublicHttps(urlStr) {
  let u;
  try { u = new URL(urlStr); } catch { throw new Error('Endpoint is not a valid URL.'); }
  if (u.protocol !== 'https:') throw new Error('Endpoint must start with https://');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local endpoints are not allowed.');
  }
  const addrs = net.isIP(host)
    ? [{ address: host }]
    : await dns.lookup(host, { all: true }).catch(() => { throw new Error('Could not resolve endpoint host.'); });
  if (addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error('Private or local endpoints are not allowed.');
  }
  return u;
}

module.exports = { checkAccess, assertPublicHttps };
