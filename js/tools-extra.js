// Extra agent tools: free public APIs and browser built-ins, no API keys.
const S = { type: 'string' };
const N = { type: 'number' };
const need = (v, name) => { const s = String(v ?? '').trim(); if (!s) throw new Error(`${name} is required`); return s; };
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(r.status === 404 ? 'Not found' : `Request failed (${r.status})`);
  return r.json();
}
const done = (output) => ({ preview: output.split('\n')[0].slice(0, 90), output });

export const EXTRA_TOOLS = [
  ['current_time', 'Current date and time, optionally in an IANA timezone.', { timezone: S }, []],
  ['weather', 'Current weather and 3-day forecast for a city.', { city: S }, ['city']],
  ['convert_currency', 'Convert money using 3-letter currency codes.', { amount: N, from: S, to: S }, ['amount', 'from', 'to']],
  ['wikipedia', 'Short encyclopedia summary of a topic.', { topic: S }, ['topic']],
  ['define_word', 'English dictionary definition.', { word: S }, ['word']],
  ['hash_text', 'Hash text with SHA-1, SHA-256, SHA-384 or SHA-512.', { text: S, algorithm: S }, ['text']],
  ['encode_text', 'base64 or url encode/decode.', { text: S, mode: { type: 'string', enum: ['base64_encode', 'base64_decode', 'url_encode', 'url_decode'] } }, ['text', 'mode']],
  ['generate_password', 'Generate a strong random password.', { length: N }, []],
];
EXTRA_TOOLS.push(
  ['dns_lookup', 'DNS records of a domain.', { domain: S, type: S }, ['domain']],
  ['subnet_calc', 'IPv4 subnet details from CIDR such as 192.168.1.10/24.', { cidr: S }, ['cidr']],
  ['jwt_decode', 'Decode a JWT header and payload (does not verify the signature).', { token: S }, ['token']],
  ['text_stats', 'Count words, characters and lines.', { text: S }, ['text']],
  ['date_diff', 'Days between two dates (YYYY-MM-DD). Empty "to" means today.', { from: S, to: S }, ['from']],
  ['format_json', 'Validate and pretty-print JSON.', { json: S }, ['json']],
  ['generate_uuid', 'Generate a random UUID.', {}, []],
  ['random_number', 'Random whole number between min and max.', { min: N, max: N }, []],
);
EXTRA_TOOLS.push(
  ['translate', 'Translate short text. Language codes such as en, ta, hi, fr.', { text: S, from: S, to: S }, ['text', 'to']],
  ['tech_news', 'Recent technology news headlines about a topic.', { topic: S }, ['topic']],
  ['github_search', 'Find popular GitHub repositories.', { query: S }, ['query']],
  ['research_papers', 'Find academic papers on a topic.', { query: S }, ['query']],
  ['book_search', 'Find books by title, author or subject.', { query: S }, ['query']],
  ['crypto_price', 'Current price of a cryptocurrency such as bitcoin.', { coin: S, currency: S }, ['coin']],
);
EXTRA_TOOLS.push(
  ['run_code', 'Run JavaScript in an isolated sandbox (no network, 5 second limit). Use console.log or return a value.', { code: S }, ['code']],
  ['show_preview', 'Show a complete self-contained HTML page (inline CSS and JS, SVG charts, no external files) in a preview panel.', { html: S, title: S }, ['html']],
);
export const EXTRA_PROMPT = '\n\nMore tools (same call format):\n' + EXTRA_TOOLS.map(([n, d, p]) => `- ${n}: ${d} args: ${Object.keys(p).join(', ') || 'none'}`).join('\n') + '\nUse run_code for calculations on data and to check code. Use show_preview to build pages or charts. Always call generate_uuid, random_number and format_json for those requests; never invent the result.';

const RUN = {
  async current_time({ timezone }) {
    const tz = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    return `${new Date().toLocaleString('en-GB', { timeZone: tz, dateStyle: 'full', timeStyle: 'long' })} (${tz})`;
  },
  async weather({ city }) {
    const g = await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(need(city, 'city'))}`);
    const p = g.results?.[0]; if (!p) throw new Error('City not found');
    const w = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto`);
    const c = w.current, d = w.daily;
    return [`${p.name}, ${p.country}: ${c.temperature_2m}°C, humidity ${c.relative_humidity_2m}%, wind ${c.wind_speed_10m} km/h`,
      ...d.time.map((t, i) => `${t}: ${d.temperature_2m_min[i]} to ${d.temperature_2m_max[i]}°C, rain ${d.precipitation_probability_max[i]}%`)].join('\n');
  },
  async convert_currency({ amount, from, to }) {
    const a = Number(amount); if (!Number.isFinite(a)) throw new Error('amount must be a number');
    const f = need(from, 'from').toUpperCase(), t = need(to, 'to').toUpperCase();
    const j = await get(`https://open.er-api.com/v6/latest/${encodeURIComponent(f)}`);
    const rate = j.rates?.[t]; if (!rate) throw new Error('Unknown currency code');
    return `${a} ${f} = ${(a * rate).toFixed(2)} ${t} (rate ${rate}, updated ${j.time_last_update_utc}, source: open.er-api.com)`;
  },
  async wikipedia({ topic }) {
    const j = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(need(topic, 'topic').replace(/ /g, '_'))}`);
    return `${j.title}: ${j.extract}\n${j.content_urls?.desktop?.page || ''}`;
  },
  async define_word({ word }) {
    const j = await get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(need(word, 'word'))}`);
    return j[0].meanings.slice(0, 3).map((m) => `${m.partOfSpeech}: ${m.definitions[0].definition}`).join('\n');
  },
  async hash_text({ text, algorithm }) {
    const alg = String(algorithm || 'SHA-256').toUpperCase().replace(/^SHA-?/, 'SHA-');
    const buf = await crypto.subtle.digest(alg, new TextEncoder().encode(need(text, 'text')));
    return `${alg}: ${[...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  },
  async encode_text({ text, mode }) {
    const s = need(text, 'text');
    if (mode === 'base64_encode') return btoa(String.fromCharCode(...new TextEncoder().encode(s)));
    if (mode === 'base64_decode') return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
    if (mode === 'url_encode') return encodeURIComponent(s);
    if (mode === 'url_decode') return decodeURIComponent(s);
    throw new Error('Unknown mode');
  },
  async generate_password({ length }) {
    const n = Math.min(64, Math.max(8, Math.floor(Number(length) || 16)));
    const set = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&-+=?';
    const limit = 256 - (256 % set.length); let out = '';
    while (out.length < n) { const [b] = crypto.getRandomValues(new Uint8Array(1)); if (b < limit) out += set[b % set.length]; }
    return out;
  },
};
const ip = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
Object.assign(RUN, {
  async dns_lookup({ domain, type }) {
    const t = String(type || 'A').toUpperCase();
    const j = await get(`https://dns.google/resolve?name=${encodeURIComponent(need(domain, 'domain'))}&type=${encodeURIComponent(t)}`);
    if (!j.Answer) throw new Error(`No ${t} records found`);
    return j.Answer.map((a) => `${a.name} ${a.TTL}s ${a.data}`).join('\n');
  },
  async subnet_calc({ cidr }) {
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)\/(\d+)$/.exec(need(cidr, 'cidr'));
    const o = m && m.slice(1, 5).map(Number), bits = m && Number(m[5]);
    if (!m || o.some((x) => x > 255) || bits > 32) throw new Error('Use IPv4 CIDR, e.g. 192.168.1.10/24');
    const addr = o.reduce((a, x) => a * 256 + x, 0), size = 2 ** (32 - bits);
    const net = Math.floor(addr / size) * size, last = net + size - 1, edge = bits >= 31;
    return `Network ${ip(net)}/${bits}, mask ${ip(2 ** 32 - size)}, broadcast ${ip(last)}, hosts ${ip(edge ? net : net + 1)} - ${ip(edge ? last : last - 1)} (${edge ? size : size - 2} usable)`;
  },
  async jwt_decode({ token }) {
    const part = need(token, 'token').split('.');
    if (part.length < 2) throw new Error('Not a JWT');
    const dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
    return `Signature NOT verified\nHeader: ${dec(part[0])}\nPayload: ${dec(part[1])}`;
  },
  async text_stats({ text }) {
    const s = need(text, 'text');
    return `${s.split(/\s+/).length} words, ${[...s].length} characters, ${s.split('\n').length} lines`;
  },
  async date_diff({ from, to }) {
    const a = Date.parse(need(from, 'from')), b = to ? Date.parse(to) : Date.parse(new Date().toISOString().slice(0, 10));
    if (Number.isNaN(a) || Number.isNaN(b)) throw new Error('Use dates as YYYY-MM-DD');
    return `${Math.round((b - a) / 86400000)} days`;
  },
  async format_json({ json }) {
    return JSON.stringify(typeof json === 'string' ? JSON.parse(need(json, 'json')) : json, null, 2);
  },
  async generate_uuid() { return crypto.randomUUID(); },
  async random_number({ min, max }) {
    const lo = Math.ceil(Number(min ?? 1)), hi = Math.floor(Number(max ?? 100));
    if (!(hi >= lo)) throw new Error('max must be at least min');
    return String(lo + (crypto.getRandomValues(new Uint32Array(1))[0] % (hi - lo + 1)));
  },
});
const q = (v, name) => encodeURIComponent(need(v, name));
Object.assign(RUN, {
  async translate({ text, from, to }) {
    const j = await get('https://api.mymemory.translated.net/get?q=' + q(text, 'text') + '&langpair=' + encodeURIComponent(from || 'en') + '|' + q(to, 'to'));
    if (Number(j.responseStatus) !== 200) throw new Error(j.responseDetails || 'Translation failed');
    return j.responseData.translatedText;
  },
  async tech_news({ topic }) {
    const j = await get('https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=6&query=' + q(topic, 'topic'));
    if (!j.hits.length) throw new Error('No news found');
    return j.hits.map((h) => h.created_at.slice(0, 10) + ' ' + h.title + ' ' + (h.url || 'https://news.ycombinator.com/item?id=' + h.objectID)).join('\n');
  },
  async github_search({ query }) {
    const j = await get('https://api.github.com/search/repositories?sort=stars&per_page=5&q=' + q(query, 'query'));
    if (!j.items.length) throw new Error('No repositories found');
    return j.items.map((r) => r.full_name + ' (' + r.stargazers_count + ' stars) ' + (r.description || '') + ' ' + r.html_url).join('\n');
  },
  async research_papers({ query }) {
    const j = await get('https://api.openalex.org/works?per-page=5&search=' + q(query, 'query'));
    if (!j.results.length) throw new Error('No papers found');
    return j.results.map((w) => w.title + ' (' + w.publication_year + ', cited ' + w.cited_by_count + ') ' + (w.doi || w.id)).join('\n');
  },
  async book_search({ query }) {
    const j = await get('https://openlibrary.org/search.json?limit=5&fields=title,author_name,first_publish_year&q=' + q(query, 'query'));
    if (!j.docs.length) throw new Error('No books found');
    return j.docs.map((b) => b.title + ' by ' + (b.author_name || ['unknown']).join(', ') + ' (' + (b.first_publish_year || '?') + ')').join('\n');
  },
  async crypto_price({ coin, currency }) {
    const c = String(currency || 'usd').toLowerCase(), id = need(coin, 'coin').toLowerCase();
    const j = await get('https://api.coingecko.com/api/v3/simple/price?ids=' + encodeURIComponent(id) + '&vs_currencies=' + encodeURIComponent(c));
    if (j[id]?.[c] === undefined) throw new Error('Unknown coin or currency');
    return id + ': ' + j[id][c] + ' ' + c.toUpperCase();
  },
});
export async function runExtra(name, args) {
  if (!Object.hasOwn(RUN, name)) throw new Error(`Unknown tool: ${name}`);
  try { return done(await RUN[name](args || {})); }
  catch (e) {
    if (e.message !== 'Sandbox did not load') throw e;
    return done(await RUN[name](args || {}));
  }
}

function sandbox() {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts'); f.src = '/sandbox.html';
  return { f, ready: new Promise((ok, no) => { f.onload = ok; setTimeout(() => no(new Error('Sandbox did not load')), 8000); }) };
}
RUN.run_code = async ({ code }) => {
  const src = need(code, 'code'), { f, ready } = sandbox();
  f.style.display = 'none'; document.body.append(f);
  let listen;
  try {
    await ready;
    const res = await new Promise((ok, no) => {
      listen = (e) => { if (e.source === f.contentWindow) ok(e.data); };
      addEventListener('message', listen);
      setTimeout(() => no(new Error('Sandbox timed out')), 8000);
      f.contentWindow.postMessage({ code: src }, '*');
    });
    if (!res.ok) throw new Error(res.out.slice(0, 2000));
    return res.out.slice(0, 4000) || '(no output)';
  } finally { removeEventListener('message', listen); f.remove(); }
};
RUN.show_preview = async ({ html, title }) => {
  const page = need(html, 'html'), { f, ready } = sandbox();
  document.getElementById('preview-panel')?.remove();
  const box = document.createElement('div'); box.id = 'preview-panel';
  box.style.cssText = 'position:fixed;inset:5%;z-index:9999;display:flex;flex-direction:column;background:#fff;color:#111;border:1px solid #888;border-radius:10px;overflow:hidden;box-shadow:0 10px 40px #0008';
  const bar = document.createElement('div'); bar.style.cssText = 'display:flex;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #ccc';
  const name = document.createElement('b'); name.textContent = title || 'Preview';
  const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = () => box.remove();
  f.style.cssText = 'flex:1;border:0;width:100%';
  bar.append(name, close); box.append(bar, f); document.body.append(box);
  await ready; f.contentWindow.postMessage({ html: page }, '*');
  return 'Preview panel opened';
};
