import { EXTRA_TOOLS } from './tools-extra.js';
// Direct browser -> provider calls (no server hop, no sign-in needed). Custom URLs still use the server proxy.
const BASES = { openai: 'https://api.openai.com/v1', openrouter: 'https://openrouter.ai/api/v1', groq: 'https://api.groq.com/openai/v1', outerspace: 'https://8080-agrjiuhtb34e5np55abljrd5le.instabox.tech/v1', apinex: 'https://api.apinex.bond/v1' };
export const isDirect = (provider) => provider === 'gemini' || provider === 'anthropic' || provider in BASES;

async function post(url, headers, body, attempt = 0, extSignal = null) {
  if (extSignal?.aborted) { const ae = new Error('Stopped by user.'); ae.aborted = true; throw ae; }
  const ctl = new AbortController();
  const onExtAbort = () => ctl.abort();
  if (extSignal) extSignal.addEventListener('abort', onExtAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(), 90000);
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch (e) {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
    if (extSignal?.aborted) { const ae = new Error('Stopped by user.'); ae.aborted = true; throw ae; }
    if (e.name === 'AbortError') throw new Error('The AI service took too long to answer. Please try again.');
    e.network = true; throw e;
  }
  clearTimeout(timer);
  if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
  if ((r.status === 502 || r.status === 503 || r.status === 504) && attempt === 0) {
    await new Promise((ok) => setTimeout(ok, 1500));
    return post(url, headers, body, 1, extSignal);
  }
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  if (!r.ok) {
    const m = (json && (json.error?.message || json.error || json.message)) || text.slice(0, 300) || r.statusText;
    throw new Error(`Provider error (${r.status}): ${typeof m === 'string' ? m : JSON.stringify(m)}`);
  }
  return json;
}

const AGENT_OPENAI_TOOLS = [
  ['web_search', 'Search the web for current facts, news, docs, or URLs.', { query: { type: 'string' } }, ['query']],
  ['read_url', 'Fetch and read the text of a public https:// web page.', { url: { type: 'string' } }, ['url']],
  ['calculate', 'Evaluate math, trigonometry, or list stats.', { expression: { type: 'string' } }, ['expression']],
  ['create_file', 'Create a downloadable file or website (.pdf, .docx, .doc, .pptx, .html, .md, .txt, .csv, .json, .svg, .js, .css, .py).', { filename: { type: 'string' }, content: { type: 'string' } }, ['filename', 'content']],
  ['save_memory', 'Save an important user preference or fact to persistent memory.', { text: { type: 'string' } }, ['text']],
  ['list_memories', 'List all saved memories.', {}, []],
  ['create_task', 'Save a reusable or scheduled task.', { title: { type: 'string' }, goal: { type: 'string' }, time: { type: 'string' }, days: { type: 'array', items: { type: 'number' } } }, ['title', 'goal']],
  ['phone_action', 'Run a tool on the paired Android phone.', { tool: { type: 'string' }, args: { type: 'object' } }, ['tool']],
  ...EXTRA_TOOLS,
].map(([name, description, properties, required]) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, ...(required.length ? { required } : {}) } },
}));

/** msgs: [{role:'user'|'assistant', content}] -> { reply, usage:{in,out} } */
export async function askDirect({ provider, model, apiKey, system, msgs, signal = null }) {
  if (provider === 'anthropic') {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, { model, max_tokens: 8192, ...(system ? { system } : {}), messages: msgs }, 0, signal);
    return { reply: (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'), usage: { in: j.usage?.input_tokens, out: j.usage?.output_tokens } };
  }
  if (provider === 'gemini') {
    const genCfg = { maxOutputTokens: 8192, ...(/^gemini-3/i.test(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) };
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': apiKey },
      { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: genCfg }, 0, signal);
    return { reply: (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join(''), usage: { in: j.usageMetadata?.promptTokenCount, out: j.usageMetadata?.candidatesTokenCount } };
  }
  const upstreamModel = provider === 'outerspace' && (model === 'mini-outerspace' || model === 'Outerspace Mini') ? 'qwen2.5:1.5b' : model;
  const useNativeTools = /gpt-oss/i.test(upstreamModel) && typeof system === 'string' && system.includes('atlas_tool');
  const body = { model: upstreamModel, messages: [...(system ? [{ role: 'system', content: system }] : []), ...msgs], ...(provider === 'outerspace' ? { max_tokens: 512 } : {}), ...(useNativeTools ? { tools: AGENT_OPENAI_TOOLS, tool_choice: 'auto' } : {}) };
  const j = await post(`${BASES[provider]}/chat/completions`, { Authorization: `Bearer ${apiKey}` }, body, 0, signal);
  const msg = j.choices?.[0]?.message;
  const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
  let reply = msg?.content || '';
  if (toolCalls.length) {
    const blocks = toolCalls.map((tc) => {
      let args = {};
      try { args = typeof tc.function?.arguments === 'string' ? JSON.parse(tc.function.arguments || '{}') : (tc.function?.arguments || {}); } catch (e) { /* ignore */ }
      return '```atlas_tool\n' + JSON.stringify({ tool: tc.function?.name, args }) + '\n```';
    });
    reply = (reply ? reply + '\n' : '') + blocks.join('\n');
  }
  return { reply, usage: { in: j.usage?.prompt_tokens, out: j.usage?.completion_tokens } };
}
