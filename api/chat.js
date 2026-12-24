const { checkAccess, assertPublicHttps, safeFetch } = require('./_lib');

const PRESETS = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  apinex: 'https://api.apinex.bond/v1',
};

function clip(s, n) { return String(s || '').slice(0, n); }

async function post(url, headers, body, pinned) {
  const hdrs = { 'Content-Type': 'application/json', ...headers };
  const r = pinned
    ? await safeFetch(url, { method: 'POST', headers: hdrs, body: JSON.stringify(body), timeoutMs: 55000 })
    : await fetch(url, { method: 'POST', headers: hdrs, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(55000) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* keep raw text */ }
  if (!r.ok) {
    const msg = (json && (json.error?.message || json.error || json.message)) || text.slice(0, 300);
    throw new Error(`Provider error (${r.status}): ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return json;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
  if (!(await checkAccess(req, res))) return;
  if (JSON.stringify(req.body || {}).length > 400000) return res.status(413).json({ error: 'Request too large.' });

  const { provider, model, apiKey, baseUrl, system, messages } = req.body || {};
  if (!apiKey || !model || !Array.isArray(messages) || !messages.length) {
    return res.status(400).json({ error: 'provider, model, apiKey and messages are required.' });
  }
  const msgs = messages.slice(-100).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: clip(m.content, 12000),
  }));
  const sys = clip(system, 4000);

  try {
    let reply = '';
    let usage = null;
    if (provider === 'anthropic') {
      const j = await post('https://api.anthropic.com/v1/messages',
        { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        { model, max_tokens: 8192, ...(sys ? { system: sys } : {}), messages: msgs });
      reply = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      usage = { in: j.usage?.input_tokens, out: j.usage?.output_tokens };
    } else if (provider === 'gemini') {
      const j = await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': apiKey },
        {
          ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}),
          contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: 8192, ...(/^gemini-3/i.test(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
        });
      reply = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
      usage = { in: j.usageMetadata?.promptTokenCount, out: j.usageMetadata?.candidatesTokenCount };
    } else if (provider === 'openai' || PRESETS[provider] || provider === 'custom') {
      let base = PRESETS[provider] || PRESETS.openai;
      if (provider === 'custom') {
        await assertPublicHttps(baseUrl);
        base = String(baseUrl).replace(/\/+$/, '');
      }
      const j = await post(`${base}/chat/completions`, { Authorization: `Bearer ${apiKey}` },
        { model, messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...msgs] }, provider === 'custom');
      reply = j.choices?.[0]?.message?.content || '';
      usage = { in: j.usage?.prompt_tokens, out: j.usage?.completion_tokens };
    } else {
      return res.status(400).json({ error: 'Unknown provider.' });
    }
    return res.status(200).json({ reply: reply || '(empty reply)', usage });
  } catch (e) {
    return res.status(502).json({ error: e.message || 'Request failed.' });
  }
};
