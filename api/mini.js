// Outerspace Mini: a small free text model for everyone, no key needed. Runs on the site's own Gemini key (server side only).
const { supabaseUser } = require('./_lib');

const HOUR = 60 * 60 * 1000;
const ANON_MAX = Number(process.env.MINI_ANON_PER_HOUR || 12), USER_MAX = Number(process.env.MINI_USER_PER_HOUR || 60);
const hits = new Map(); // best-effort per-instance counters
function limited(key, max) {
  const now = Date.now(); const arr = (hits.get(key) || []).filter((t) => now - t < HOUR);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); if (hits.size > 8000) hits.clear(); return false;
}
const PREFACE = 'You are Outerspace Mini, a small, fast and friendly text assistant inside the Outerspace app. Reply in the language the user writes in. Be accurate and concise. If a task needs files, images or live data you cannot access, say so briefly and offer the closest help. ';
const clip = (s, n) => String(s || '').slice(0, n);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
  const site = String(req.headers['sec-fetch-site'] || ''); if (site && site !== 'same-origin' && site !== 'none') return res.status(403).json({ error: 'Not allowed.' });
  const body = req.body; if (!body || typeof body !== 'object' || !Array.isArray(body.messages)) return res.status(400).json({ error: 'messages are required.' });
  const keys = String(process.env.MINI_GEMINI_KEYS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const models = String(process.env.MINI_MODELS || 'gemini-3.1-flash-lite,gemini-2.5-flash-lite').split(',').map((s) => s.trim()).filter(Boolean);
  if (!keys.length) return res.status(503).json({ error: 'Outerspace Mini is not set up on this server yet. Add your own AI key in Settings → Model.' });

  const su = await supabaseUser(req, { anyUser: true });
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown').split(',')[0].trim();
  if (su.ok ? limited('u:' + su.uid, USER_MAX) : limited('ip:' + ip, ANON_MAX)) {
    return res.status(429).json({ error: su.ok ? `You reached the free Outerspace Mini limit (${USER_MAX} messages per hour). Please wait a bit, or add your own AI key in Settings → Model.` : `You reached the free limit for visitors (${ANON_MAX} messages per hour). Sign in with Google for more, or add your own AI key in Settings → Model.` });
  }

  const msgs = body.messages.slice(-14).map((m) => ({ role: m && m.role === 'assistant' ? 'model' : 'user', parts: [{ text: clip(m && m.content, 4000) }] })).filter((m) => m.parts[0].text.trim());
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return res.status(400).json({ error: 'The last message must come from the user.' });
  if (msgs.reduce((n, m) => n + m.parts[0].text.length, 0) > 24000) return res.status(413).json({ error: 'The conversation is too long for Outerspace Mini. Start a new chat.' });
  const payload = JSON.stringify({ systemInstruction: { parts: [{ text: PREFACE + clip(body.system, 12000) }] }, contents: msgs, generationConfig: { maxOutputTokens: 1024, temperature: 0.7 } });

  const start = Math.floor(Math.random() * keys.length); let lastStatus = 0;
  for (const model of models) {
    for (let k = 0; k < keys.length; k++) {
      const key = keys[(start + k) % keys.length];
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: payload, signal: AbortSignal.timeout(25000) });
        lastStatus = r.status;
        if (r.ok) {
          const j = await r.json(); const parts = j.candidates?.[0]?.content?.parts || []; let reply = parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
          // An empty, non-blocked answer is usually a one-off: try the next key or model.
          if (!reply && !j.promptFeedback?.blockReason && j.candidates?.[0]?.finishReason !== 'SAFETY') { console.warn('mini empty', model, j.candidates?.[0]?.finishReason); lastStatus = r.status; continue; }
          if (!reply) reply = j.promptFeedback?.blockReason || j.candidates?.[0]?.finishReason === 'SAFETY' ? 'I can’t help with that request.' : '(No answer came back. Please try again.)';
          return res.status(200).json({ reply, usage: { in: j.usageMetadata?.promptTokenCount, out: j.usageMetadata?.candidatesTokenCount }, model: 'atlas-mini' });
        }
        if (![429, 500, 502, 503, 504].includes(r.status)) break; // config problem: do not hammer other keys
      } catch (e) { lastStatus = 0; /* timeout or network: try the next one */ }
    }
  }
  return res.status(503).json({ error: lastStatus === 429 ? 'Outerspace Mini is very busy right now (shared free limit). Please try again in a minute, or add your own AI key in Settings → Model.' : 'Outerspace Mini is temporarily unavailable. Please try again, or add your own AI key in Settings → Model.' });
};
