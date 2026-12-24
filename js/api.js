import { S, systemPrompt, addUsage, setS } from './store.js';
import { promptDialog, choiceDialog } from './ui.js';
import * as auth from './auth.js';
import { askDirect, isDirect } from './llm.js';

async function post(path, body, retried, signal) {
  const headers = { 'Content-Type': 'application/json' };
  if (S().accessCode) headers['x-atlas-code'] = S().accessCode;
  const tok = await auth.freshToken().catch(() => ''); if (tok) headers['x-atlas-token'] = tok;
  const r = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body), ...(signal ? { signal } : {}) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !retried) {
    const opts = auth.configured() && !auth.user() ? [{ value: 'google', label: 'Continue with Google', cls: 'btn' }] : [];
    opts.push({ value: 'code', label: 'I have an access code', cls: 'btn sec' }, { value: 'cancel', label: 'Cancel', cls: 'btn sec' });
    const choice = await choiceDialog('Sign in to continue', auth.user() ? 'This account is not allowed to use the server features. You can use an access code instead.' : 'Sign in with Google to use Outerspace. Your chats, memory and saved tasks will sync across your devices.', opts);
    if (choice === 'google') { await auth.signInGoogle(); throw new Error('Redirecting to Google…'); }
    if (choice === 'code') {
      const code = await promptDialog('Access code', 'Enter the access code.', '', 'password');
      if (code) { setS({ accessCode: code }); return post(path, body, true); }
    }
  }
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

function explain(msg) {
  const m = String(msg || '');
  if (/\((401|403)\)|api key not valid|invalid api key|incorrect api key|unauthorized/i.test(m)) return m + '\n\nTip: the key was rejected. Check you copied all of it and picked the matching provider. Settings → Model → How to get an API key.';
  if (/\(402\)|insufficient|credit balance|billing|payment/i.test(m)) return m + '\n\nTip: this account has no credit or the model needs a paid plan. Add credit, or try a free option such as Google Gemini or Groq.';
  if (/\(429\)|rate limit|quota|too many requests/i.test(m)) return m + '\n\nTip: you hit the rate limit. Wait a minute and try again.';
  if (/\(404\)|model.*not found|not found.*model/i.test(m)) return m + '\n\nTip: check the model name in Settings → Model.';
  return m;
}
function trimHistory(history, provider) {
  const maxMsgs = provider === 'outerspace' ? 40 : 120;
  const maxChars = provider === 'outerspace' ? 12000 : 120000;
  const all = history.filter((m) => m.role === 'user' || m.role === 'assistant');
  const out = [];
  let total = 0;
  for (let i = all.length - 1; i >= 0 && out.length < maxMsgs; i--) {
    const content = String(all[i].text || '');
    if (out.length && total + content.length > maxChars) break;
    out.push({ role: all[i].role, content });
    total += content.length;
  }
  return out.reverse();
}

export async function askModel(history, extra = '', signal = null) {
  const s = S();
  const useMini = s.provider === 'mini' || (!s.apiKey && s.provider !== 'custom');
  if (!useMini && !s.apiKey) throw new Error('No API key yet. Open Settings → Model and add one.');
  if (!useMini && !s.model) throw new Error('No model set. Open Settings → Model.');
  const messages = trimHistory(history, useMini ? 'mini' : s.provider);
  const sys = systemPrompt() + (extra ? '\n\n' + extra : ''); const viaServer = () => post('/api/chat', { provider: s.provider, model: s.model, apiKey: s.apiKey, baseUrl: s.baseUrl, system: sys, messages }, false, signal);
  let j;
  if (useMini) {
    // Outerspace Mini: free small model on the site's own key. No key needed; signed-in users get a higher limit.
    j = await post('/api/mini', { system: sys, messages }, false, signal);
  } else try {
    if (isDirect(s.provider)) {
      // Built-in providers are called straight from the browser: no sign-in needed and the key never touches our server.
      try { j = await askDirect({ provider: s.provider, model: s.model, apiKey: s.apiKey, system: sys, msgs: messages, signal }); }
      catch (e) { if (e.aborted || e.name === 'AbortError' || !e.network) throw e; j = await viaServer(); } // blocked by a network or extension: fall back to the server
    } else j = await viaServer();
  } catch (e) { if (e.aborted || e.name === 'AbortError') throw e; throw new Error(explain(e.message)); }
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
