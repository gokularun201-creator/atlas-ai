import { S, systemPrompt, addUsage, setS } from './store.js';
import { promptDialog } from './ui.js';
import * as auth from './auth.js';

async function post(path, body, retried) {
  const headers = { 'Content-Type': 'application/json' };
  if (S().accessCode) headers['x-atlas-code'] = S().accessCode;
  const tok = await auth.freshToken().catch(() => ''); if (tok) headers['x-atlas-token'] = tok;
  const r = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !retried) {
    const code = await promptDialog('Access code', 'This site is protected. Enter the access code set on the server.', '', 'password');
    if (code) { setS({ accessCode: code }); return post(path, body, true); }
  }
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

export async function askModel(history) {
  const s = S();
  if (!s.apiKey) throw new Error('No API key yet. Open Settings → Model and add one.');
  if (!s.model) throw new Error('No model set. Open Settings → Model.');
  const messages = history.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({ role: m.role, content: m.text }));
  const j = await post('/api/chat', { provider: s.provider, model: s.model, apiKey: s.apiKey, baseUrl: s.baseUrl, system: systemPrompt(), messages });
  const chars = (t) => Math.ceil(String(t || '').length / 4);
  if (j.usage && (j.usage.in || j.usage.out)) addUsage(j.usage.in, j.usage.out, false);
  else addUsage(chars(systemPrompt()) + messages.reduce((n, m) => n + chars(m.content), 0), chars(j.reply), true);
  return j.reply;
}

export async function phone(tool, args) {
  const s = S();
  if (!s.endpoint || !s.token) throw new Error('Phone control isn’t set up. Open Settings → Phone control.');
  const j = await post('/api/atlas', { endpoint: s.endpoint, token: s.token, tool, args: args || {} });
  return j;
}
