// Direct browser -> provider calls (no server hop, no sign-in needed). Custom URLs still use the server proxy.
const BASES = { openai: 'https://api.openai.com/v1', openrouter: 'https://openrouter.ai/api/v1', groq: 'https://api.groq.com/openai/v1', apinex: 'https://api.apinex.bond/v1' };
export const isDirect = (provider) => provider === 'gemini' || provider === 'anthropic' || provider in BASES;

async function post(url, headers, body, attempt = 0) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 60000); let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch (e) { clearTimeout(timer); if (e.name === 'AbortError') throw new Error('The AI service took too long to answer. Please try again.'); e.network = true; throw e; }
  clearTimeout(timer);
  if ((r.status === 502 || r.status === 503) && attempt === 0) {
    await new Promise((ok) => setTimeout(ok, 1500));
    return post(url, headers, body, 1);
  }
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  if (!r.ok) {
    const m = (json && (json.error?.message || json.error || json.message)) || text.slice(0, 300) || r.statusText;
    throw new Error(`Provider error (${r.status}): ${typeof m === 'string' ? m : JSON.stringify(m)}`);
  }
  return json;
}

/** msgs: [{role:'user'|'assistant', content}] -> { reply, usage:{in,out} } */
export async function askDirect({ provider, model, apiKey, system, msgs }) {
  if (provider === 'anthropic') {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, { model, max_tokens: 2048, ...(system ? { system } : {}), messages: msgs });
    return { reply: (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'), usage: { in: j.usage?.input_tokens, out: j.usage?.output_tokens } };
  }
  if (provider === 'gemini') {
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': apiKey },
      { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })) });
    return { reply: (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''), usage: { in: j.usageMetadata?.promptTokenCount, out: j.usageMetadata?.candidatesTokenCount } };
  }
  const j = await post(`${BASES[provider]}/chat/completions`, { Authorization: `Bearer ${apiKey}` }, { model, messages: [...(system ? [{ role: 'system', content: system }] : []), ...msgs] });
  return { reply: j.choices?.[0]?.message?.content || '', usage: { in: j.usage?.prompt_tokens, out: j.usage?.completion_tokens } };
}
