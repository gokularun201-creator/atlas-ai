const { assertPublicHttps, safeFetch } = require('./_lib');

// Simple per-instance rate limiter (30 requests / minute / IP)
const hits = new Map();
function rateLimited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 2000) hits.clear();
  return arr.length > 30;
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripHtml(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function unwrapDdgUrl(href) {
  const h = decodeEntities(href);
  if (h.startsWith('//')) return 'https:' + h;
  try {
    const u = new URL(h, 'https://html.duckduckgo.com');
    const target = u.searchParams.get('uddg');
    if (target) return target;
    return u.href;
  } catch {
    return h;
  }
}

async function webSearch(query) {
  const q = String(query || '').trim().slice(0, 300);
  if (!q) throw new Error('Search query is required.');

  const results = [];
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (r.ok) {
      const html = await r.text();
      const blocks = html.split(/class="result__body"/).slice(1, 8);
      for (const b of blocks) {
        const titleM = b.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
        if (!titleM) continue;
        const snipM = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/);
        const url = unwrapDdgUrl(titleM[1]);
        const title = stripHtml(titleM[2]);
        const snippet = snipM ? stripHtml(snipM[1]) : '';
        if (title && url && /^https?:\/\//i.test(url)) {
          results.push({ title, url, snippet });
        }
      }
    }
  } catch { /* fall through to instant answer */ }

  if (!results.length) {
    try {
      const r2 = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`, {
        signal: AbortSignal.timeout(8000),
      });
      if (r2.ok) {
        const j = await r2.json();
        if (j.AbstractText) {
          results.push({ title: j.Heading || q, url: j.AbstractURL || '', snippet: j.AbstractText });
        }
        for (const t of (j.RelatedTopics || []).slice(0, 5)) {
          if (t.Text && t.FirstURL) results.push({ title: t.Text.split(' - ')[0], url: t.FirstURL, snippet: t.Text });
        }
      }
    } catch { /* ignore */ }
  }

  if (!results.length) {
    try {
      const r3 = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&format=json`, {
        headers: { 'User-Agent': 'OuterspaceAgent/1.0 (+https://outerspace-ai-agent.vercel.app)' },
        signal: AbortSignal.timeout(8000),
      });
      if (r3.ok) {
        const j3 = await r3.json();
        for (const item of (j3.query?.search || []).slice(0, 5)) {
          const title = String(item.title || '');
          const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
          const snippet = stripHtml(item.snippet || '');
          if (title) results.push({ title, url, snippet });
        }
      }
    } catch { /* ignore */ }
  }

  return { query: q, results: results.slice(0, 6) };
}

async function readUrl(rawUrl) {
  const u = await assertPublicHttps(rawUrl);
  const r = await safeFetch(u.href, {
    method: 'GET',
    headers: {
      'User-Agent': 'OuterspaceAgent/1.0 (+https://outerspace-ai-agent.vercel.app)',
      Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8',
    },
    timeoutMs: 15000,
  });
  if (!r.ok) throw new Error(`Page returned HTTP ${r.status}`);
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  const raw = await r.text();
  if (ct.includes('application/json')) {
    return { url: u.href, title: u.hostname, content: raw.slice(0, 12000) };
  }
  const titleM = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleM ? stripHtml(titleM[1]) : u.hostname;
  const bodyM = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const text = stripHtml(bodyM ? bodyM[1] : raw).slice(0, 12000);
  return { url: u.href, title, content: text || '(no readable text found)' };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many web requests. Please wait a moment.' });

  const { action, query, url } = req.body || {};
  try {
    if (action === 'search') return res.status(200).json(await webSearch(query));
    if (action === 'read') return res.status(200).json(await readUrl(url));
    return res.status(400).json({ error: 'Unknown action. Use "search" or "read".' });
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Web tool failed.' });
  }
};
