import { el, icon, uid, dayKey, md } from './util.js';
import { markdownToPdf, download, fileName, titleFrom, PDF_REQUEST_HINT } from './pdf.js';
import * as st from './store.js';
import { askModel, phone } from './api.js';
import { toast, confirmDialog, promptDialog } from './ui.js';
import { runTask } from './chat.js';
import * as auth from './auth.js';

const refresh = () => document.dispatchEvent(new Event('atlas:refresh'));
export const REPO = 'https://github.com/gokularun201-creator/atlas-app';
export function applyTheme() {
  const r = document.documentElement; const s = st.S();
  if (s.theme === 'light' || s.theme === 'dark') r.setAttribute('data-theme', s.theme); else r.removeAttribute('data-theme');
  r.setAttribute('data-accent', s.accent);
}

// ---------- building blocks ----------
const group = (title, ...rows) => [title ? el('div', { class: 'group-title', text: title }) : null, el('div', { class: 'group' }, rows.flat())];
const link = (ic, label, value, href, sub) => el('button', { class: 'rowi', onclick: () => { location.hash = href; } },
  ic ? el('span', { class: 'lead' }, icon(ic)) : null, el('span', { class: 'tx' }, label, sub ? el('small', { text: sub }) : null),
  value ? el('span', { class: 'val', text: value }) : null, el('span', { class: 'chev' }, icon('chevR', 'sm')));
const field = (label, input) => el('label', { class: 'field' }, el('span', { text: label }), input);
const note = (t) => el('div', { class: 'note', text: t });
const toggle = (label, sub, on, onChange) => { const cb = el('input', { type: 'checkbox', 'aria-label': label }); cb.checked = !!on; cb.addEventListener('change', () => onChange(cb.checked));
  return el('div', { class: 'rowi' }, el('span', { class: 'tx' }, label, sub ? el('small', { text: sub }) : null), el('label', { class: 'switch' }, cb, el('i'))); };
function page(title, back, ...content) {
  return el('div', { class: 'page' }, el('div', { class: 'topbar' }, el('button', { class: 'ic-btn', 'aria-label': 'Back', onclick: () => { document.dispatchEvent(new CustomEvent('atlas:back', { detail: back })); } }, icon('back')), el('div', { class: 'title', text: title }), el('span', { class: 'ic-btn' })),
    el('div', { class: 'body' }, el('div', { class: 'inner' }, content.flat())));
}
const seg = (opts, cur, onPick) => el('div', { class: 'seg' }, opts.map(([v, l]) => el('button', { class: v === cur ? 'on' : '', onclick: () => onPick(v), text: l })));

function shareOuterspace() {
  const url = 'https://outerspace-ai-agent.vercel.app/';
  if (navigator.share) {
    navigator.share({ title: 'Outerspace AI Agent', text: 'Free AI agent in your browser for web search, PDFs, files, math & Android phone control.', url }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(url).then(() => toast('Link copied — share Outerspace with friends!'), () => toast(url));
}

// ---------- pages ----------
function welcome(openDrawer) {
  const cap = (ic, t, b) => el('div', { class: 'mkt-card' }, el('div', { class: 'mkt-ic' }, icon(ic)), el('h3', { text: t }), el('p', { text: b }));
  const stat = (v, l) => el('div', { class: 'mkt-stat' }, el('b', { text: v }), el('span', { text: l }));
  const step = (n, t, b) => el('div', { class: 'rowi' }, el('span', { class: 'lead mkt-num', text: String(n) }), el('span', { class: 'tx' }, t, el('small', { text: b })));
  return el('div', { class: 'page' },
    el('div', { class: 'topbar only-narrow' }, el('button', { class: 'ic-btn', title: 'Chats', 'aria-label': 'Chats', onclick: () => openDrawer && openDrawer() }, icon('menu')), el('div', { class: 'title', text: 'Outerspace' }), el('span', { class: 'ic-btn' })),
    el('div', { class: 'body' }, el('div', { class: 'inner' },
      el('div', { class: 'hero mkt-hero' },
        el('div', { class: 'logo big', text: 'O' }),
        el('span', { class: 'pill ok mkt-badge', text: 'Free & Open Source · No Subscription' }),
        el('h1', { text: 'Your AI Agent That Actually Gets Things Done' }),
        el('p', { text: 'Search the live web, read pages, compute exact math, create downloadable PDFs & CSVs, remember your preferences, and automate your Android phone—all from one fast web app.' })),
      el('div', { class: 'row mkt-cta' },
        auth.configured() && !auth.user() ? null : el('button', { class: 'btn', onclick: () => { st.setS({ onboarded: true }); location.hash = '#/settings/model'; }, text: 'Start Free in 60s' }),
        auth.configured() && !auth.user() ? null : el('button', { class: 'btn sec', onclick: () => { st.setS({ onboarded: true }); location.hash = '#/chat'; }, text: 'Explore Chat' }),
        el('button', { class: 'btn sec', onclick: shareOuterspace }, icon('globe', 'sm'), 'Share Outerspace')),
      googleBtn(),
      el('div', { class: 'mkt-stats' },
        stat('$0', 'Platform fee'),
        stat('7+', 'AI providers'),
        stat('8', 'Agent tools'),
        stat('100%', 'Local key privacy')),
      el('div', { class: 'group-title', text: 'Why people choose Outerspace' }),
      el('div', { class: 'mkt-grid' },
        cap('globe', 'Live Web Search & Reader', 'Finds up-to-date facts and reads public web pages cleanly—no hallucinated links.'),
        cap('folder', 'PDFs, Docs, Slides & Websites', 'Generates downloadable PDF, Word (.docx), PowerPoint (.pptx), CSV, JSON, and live-preview HTML websites.'),
        cap('bolt', 'Multi-Step Agent Mode', 'Plans, calculates, searches, and shows live collapsible step cards while working.'),
        cap('cpu', 'Bring Any AI Model', 'Use free tiers from Google Gemini, OpenRouter, or Groq—or switch to Claude & OpenAI anytime.'),
        cap('bulb', 'Persistent Memory', 'Remembers your preferences and instructions across chats without repeating yourself.'),
        cap('phone', 'Android Phone Control', 'Optionally connect the companion Android app to tap, type, and run scheduled phone tasks.')),
      el('div', { class: 'group-title', text: 'Get started in 3 easy steps' }),
      el('div', { class: 'group' },
        step(1, 'Pick a free AI key', 'Choose Google Gemini, OpenRouter, or Groq—our built-in guide gets you a free key in under 2 minutes.'),
        step(2, 'Ask Outerspace anything', 'Watch Outerspace search the web, calculate numbers, attach files, or draft PDFs step-by-step.'),
        step(3, 'Keep your data private', 'Your API keys stay in your browser only. Your chats sync across devices with your Google account.')),
      note(auth.user() ? 'Ready to try it? Tap “Start Free in 60s” above—no credit card required.' : 'Sign in with Google above to start.'))));
}
function settings() {
  const s = st.S();
  return page('Settings', '#/chat',
    group('', link('user', 'Account', auth.user() ? auth.user().email : (auth.configured() ? 'Sign in' : 'Off'), '#/account')),
    group('', link('cpu', 'Model', (s.provider === 'mini' || !s.apiKey) ? 'Outerspace Mini (free)' : s.model, '#/settings/model'), link('help', 'How to get an API key', '', '#/keyhelp', 'Step-by-step for Gemini, Groq, Claude, OpenAI and more')),
    group('Capabilities', link('phone', 'Phone control', st.phoneReady() ? 'Connected' : 'Not set', '#/phone'), link('clock', 'Scheduled tasks', String(st.saved().length || ''), '#/plans')),
    group('Preferences', link('user', 'Persona', st.PERSONAS[s.persona]?.[0], '#/persona'), link('globe', 'Language & appearance', s.theme === 'system' ? 'System' : s.theme === 'dark' ? 'Dark' : 'Light', '#/appearance'), link('bulb', 'Memory & skills', String(st.memory().length || ''), '#/memory')),
    group('Data', link('chart', 'Usage', '', '#/usage'), link('db', 'Backup & data', '', '#/backup')),
    group('Advanced', link('shield', 'Access & advanced', '', '#/advanced')),
    group('', link('info', 'About Outerspace', 'Web 1.0', '#/about')));
}

// ---------- API key guides ----------
export const GUIDE = {
  mini: { name: 'Outerspace Mini', tag: 'Free', best: 'No key, no download: just chat', url: '', open: '', fmt: 'No key needed', model: 'atlas-mini',
    steps: ['Choose Outerspace Mini and tap Save. That is all, there is nothing to install or download.', 'It is a small, fast model for everyday questions, writing, summaries and translation. It only handles text.', 'For harder tasks, longer answers or your own limits, add your own key for a bigger model.'],
    note: 'Free use is shared and limited: about 12 messages per hour for visitors and 60 per hour when you sign in with Google. Your messages are sent through this site to Google’s Gemini free tier, which may use them to improve its products, so do not send private data.' },
  gemini: { name: 'Google Gemini', tag: 'Free tier', best: 'Best to start: free, fast, no card needed', url: 'https://aistudio.google.com/apikey', open: 'Open Google AI Studio', fmt: 'Starts with AIza… or AQ.…', model: 'gemini-2.5-flash',
    steps: ['Open Google AI Studio (button below) and sign in with your Google account.', 'Tap “Create API key”. Choose “Create API key in new project” if it asks.', 'Copy the key it shows you.'],
    note: 'The free tier has daily limits and is not available in every country. On the free tier Google may use your prompts to improve its products, so do not send private data.' },
  groq: { name: 'Groq', tag: 'Free tier', best: 'Very fast open models, free to start', url: 'https://console.groq.com/keys', open: 'Open Groq keys page', fmt: 'Starts with gsk_', model: 'qwen/qwen3.8-27b',
    steps: ['Open the Groq keys page and sign up (Google or email).', 'Tap “Create API Key”, give it a name such as Outerspace.', 'Copy the key right away. Groq shows it only once.'],
    note: 'The free plan is rate-limited. Paid plans remove most limits.' },
  openrouter: { name: 'OpenRouter', tag: 'Free + paid models', best: 'One key for hundreds of models, some free', url: 'https://openrouter.ai/settings/keys', open: 'Open OpenRouter keys page', fmt: 'Starts with sk-or-', model: 'openrouter/free',
    steps: ['Open OpenRouter and sign in.', 'Tap “Create Key”, name it Outerspace and create it.', 'Copy the key. Use openrouter/free for free models, or add credit under Credits for paid models.'],
    note: 'The model id is written like provider/model-name, for example openrouter/free or openrouter/auto.' },
  anthropic: { name: 'Anthropic (Claude)', tag: 'Paid', best: 'Claude models, pay-as-you-go', url: 'https://platform.claude.com/docs/en/get-api-key', open: 'Open Claude API key guide', fmt: 'Starts with sk-ant-', model: 'claude-sonnet-4-5',
    steps: ['Open the guide (button below), sign in to the Claude Console and go to Settings → API keys.', 'Tap “Create key”, name it Outerspace and create it.', 'Copy the key at once, it is shown only once. Add credit under Billing, because the API is billed separately from a Claude.ai subscription.'],
    note: 'Without credit you will get a “credit balance too low” error.' },
  openai: { name: 'OpenAI', tag: 'Paid', best: 'GPT models, pay-as-you-go', url: 'https://platform.openai.com/api-keys', open: 'Open OpenAI keys page', fmt: 'Starts with sk-', model: 'gpt-4o-mini',
    steps: ['Open the OpenAI keys page and sign in.', 'Tap “Create new secret key”, name it Outerspace and create it.', 'Copy the key at once, it is shown only once. Add prepaid credit under Billing, because a ChatGPT subscription does not include API use.'],
    note: 'Set a monthly spending limit in Billing to stay safe.' },
  apinex: { name: 'APInex', tag: 'Top-up needed', best: 'Reseller with free daily tokens after a top-up', url: 'https://apinex.bond', open: 'Open APInex', fmt: 'Starts with sk-apx-', model: 'free/deepseek-v4.1-flash',
    steps: ['Open APInex and sign in with Google.', 'Go to Billing and top up at least $7. This unlocks the free daily tokens. Some models need a subscription instead.', 'Open API Keys, create a key and copy it.'],
    note: 'APInex is a third-party reseller, so trust it accordingly. Model ids look like free/deepseek-v4.1-flash.' },
  outerspace: { name: 'Outerspace', tag: 'Cloud VM', best: 'Self-hosted Qwen 2.5 3B on your InstaBox server', url: 'https://dashboard.instabox.sh/machines?open=m_agrjiuhtb34e5np55abljrd5le', open: 'Open InstaBox machine', fmt: 'Starts with sk-outerspace-', model: 'mini-outerspace',
    steps: ['Resume your garuda-mokka machine on InstaBox so the Ollama proxy on port 8080 is running.', 'Paste your sk-outerspace-… API key and choose mini-outerspace.'],
    note: 'Runs on your own InstaBox Free Plan VM (pauses after 30 min idle / 2 hours max runtime).' },
  custom: { name: 'Other (OpenAI-compatible)', tag: 'Advanced', best: 'Any service that copies the OpenAI API', url: '', open: '', fmt: 'Depends on the service', model: '',
    steps: ['Find the service’s “Base URL”. It must start with https:// and usually ends in /v1, for example https://api.mistral.ai/v1, https://api.together.xyz/v1 or https://api.deepseek.com.', 'Create an API key on that service and copy it.', 'Pick “OpenAI-compatible (custom URL)” as provider, paste the Base URL, the key, and the exact model id from the service’s model list.'],
    note: 'Servers on your own computer (localhost, Ollama) cannot be reached, because requests go through this site’s server.' },
};
export function detectProvider(key) {
  const k = String(key || '').trim();
  if (/^sk-ant-/.test(k)) return 'anthropic'; if (/^sk-or-/.test(k)) return 'openrouter'; if (/^gsk_/.test(k)) return 'groq';
  if (/^sk-apx-?/.test(k)) return 'apinex'; if (/^sk-outerspace-/.test(k)) return 'outerspace'; if (/^(AIza|AQ\.)/.test(k)) return 'gemini'; if (/^sk-/.test(k)) return 'openai'; return null;
}
function guideCard(p, opts = {}) {
  const g = GUIDE[p]; if (!g) return null;
  return el('div', { class: 'group guide' },
    el('div', { class: 'rowi' }, el('span', { class: 'tx' }, g.name, el('small', { text: g.best })), el('span', { class: 'pill ' + (g.tag === 'Free tier' ? 'ok' : g.tag === 'Paid' ? 'warn' : ''), text: g.tag })),
    el('ol', { class: 'steps' }, g.steps.map((s) => el('li', { text: s })),
      p !== 'mini' ? el('li', { text: 'Come back to Outerspace, paste the key into “API key”, tap Save, then tap “Test model”.' }) : null),
    el('div', { class: 'note', text: 'Key format: ' + g.fmt + (g.model ? ' · Suggested model: ' + g.model : '') }),
    g.note ? el('div', { class: 'note', text: g.note }) : null,
    el('div', { class: 'row' }, g.url ? el('a', { class: 'btn', href: g.url, target: '_blank', rel: 'noopener noreferrer' }, icon('globe', 'sm'), g.open) : null,
      opts.use ? el('button', { class: 'btn sec', onclick: () => { const s = st.S(); st.setS({ provider: p, model: s.models?.[p] || g.model || s.model, apiKey: s.keys?.[p] ?? '' }); location.hash = '#/settings/model'; } }, 'Use ' + g.name) : null));
}

export const SUGGEST = st.SUGGEST;
function modelPage() {
  const s = st.S(); const out = el('div', { class: 'note', role: 'status' });
  const prov = el('select', {}, Object.entries(st.PROVIDERS).map(([k, v]) => el('option', { value: k, text: v[0], selected: k === s.provider })));
  const dl = el('datalist', { id: 'models' }); const model = el('input', { value: s.model, list: 'models', autocomplete: 'off', placeholder: 'Model id' });
  const chips = el('div', { class: 'model-pills' });
  const base = el('input', { value: s.baseUrl, placeholder: 'https://example.com/v1', autocomplete: 'off' }); const baseF = field('Base URL (https)', base);
  const key = el('input', { type: 'password', value: s.apiKey, autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste your API key here' });
  const eye = el('button', { class: 'ic-btn', type: 'button', title: 'Show or hide key', 'aria-label': 'Show or hide key', onclick: () => { key.type = key.type === 'password' ? 'text' : 'password'; } }, icon('eye', 'sm'));
  const keyF = el('label', { class: 'field keyrow' }, el('span', { text: 'API key' }), el('div', { class: 'keyline' }, key, eye));
  const hint = el('div', { class: 'note hintline', role: 'status' }); const host = el('div'); const keyBox = el('div', {}, group('Step 2 · Paste your key', keyF));
  const paintGuide = () => { host.replaceChildren(el('div', { class: 'group-title', text: prov.value === 'mini' ? 'About Outerspace Mini' : 'How to get a ' + (GUIDE[prov.value]?.name || 'key') + ' API key' }), guideCard(prov.value)); };
  const paintChips = () => {
    const list = SUGGEST[prov.value] || [];
    chips.hidden = !list.length;
    chips.replaceChildren(...list.map((m) => el('button', {
      type: 'button',
      class: 'idea' + (model.value.trim() === m ? ' mode agent' : ''),
      text: m,
      onclick: () => { model.value = m; paintChips(); },
    })));
  };
  const fillSug = () => { dl.replaceChildren(...(SUGGEST[prov.value] || []).map((m) => el('option', { value: m }))); baseF.hidden = prov.value !== 'custom'; keyBox.hidden = hint.hidden = prov.value === 'mini'; paintChips(); paintGuide(); checkKey(); };
  const checkKey = () => {
    key.value = key.value.replace(/\s+/g, ''); hint.replaceChildren();
    const d = detectProvider(key.value);
    if (key.value && d && d !== prov.value) hint.append('This key looks like it is from ' + GUIDE[d].name + '. ', el('button', { class: 'linkbtn', type: 'button', onclick: () => { prov.value = d; model.value = st.S().models?.[d] || st.PROVIDERS[d][1]; fillSug(); } }, 'Switch to ' + GUIDE[d].name));
    else if (key.value && d) hint.append('Key format looks right for ' + GUIDE[d].name + '.');
    else if (!key.value) hint.append('No key yet? Follow the steps below. It takes about 2 minutes.');
  };
  key.addEventListener('input', checkKey);
  model.addEventListener('input', paintChips);
  prov.addEventListener('change', () => {
    const cur = st.S();
    model.value = cur.models?.[prov.value] || st.PROVIDERS[prov.value][1];
    key.value = cur.keys?.[prov.value] || '';
    fillSug();
  });
  fillSug();
  const saveAll = () => st.setS({ provider: prov.value, model: model.value.trim(), baseUrl: base.value.trim(), apiKey: key.value.trim() });
  const test = el('button', { class: 'btn sec', onclick: async () => { saveAll(); out.textContent = 'Testing…'; try { const r = await askModel([{ role: 'user', text: 'Reply with the single word: ready' }]); out.textContent = 'Works ✓  The model replied: ' + r.slice(0, 80); } catch (e) { out.textContent = e.message; } }, text: 'Test model' });
  return page('Model', '#/settings',
    note('Outerspace remembers your API key for each provider separately, so you can switch between providers and models anytime.'),
    group('Step 1 · Choose a service', field('Provider', prov), field('Model', model), chips, dl, baseF),
    keyBox, hint,
    el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => {
      if (prov.value !== 'mini' && !key.value.trim()) { out.textContent = 'Please paste an API key first.'; toast('Enter an API key first'); key.focus(); return; }
      if (prov.value === 'custom' && !base.value.trim()) { out.textContent = 'Please enter a Base URL for custom provider.'; toast('Enter a Base URL'); base.focus(); return; }
      saveAll(); toast('Saved'); location.hash = '#/chat';
    }, text: 'Save' }), test), out,
    host,
    group('', link('help', 'All providers, tips and fixes', '', '#/keyhelp')),
    note('Your key stays in this browser. For the built-in services your messages go straight from your browser to the service you chose, without passing through this site’s server. Only a custom URL is forwarded through the server.'));
}
function keyHelpPage() {
  const faq = (q, a) => el('details', { class: 'faq' }, el('summary', { text: q }), el('p', { text: a }));
  return page('How to get an API key', '#/settings/model',
    note('An API key lets Outerspace talk to an AI service for you. You make one on the service’s website, copy it, and paste it in Settings → Model. Start with Google Gemini or Groq, both have a free tier.'),
    Object.keys(GUIDE).map((p) => [el('div', { class: 'group-title', text: GUIDE[p].name }), guideCard(p, { use: true })]),
    el('div', { class: 'group-title', text: 'Questions and fixes' }),
    el('div', { class: 'group' },
      faq('Is it safe to paste my key here?', 'The key is stored only in your browser. For Gemini, Claude, OpenAI, OpenRouter, Groq and APInex it is sent straight to that service, not through this site’s server. Use a key made just for Outerspace, set a spending limit with paid services, and delete the key if you ever lose your device.'),
      faq('“Invalid key”, 401 or 403 error', 'The key was rejected. Check that you copied all of it with no spaces, and that the Provider matches where you made the key. Make a new key if in doubt.'),
      faq('“Payment”, 402 or “credit balance too low”', 'The account has no credit, or the model needs a paid plan. Add credit with the service, or switch to a free option such as Google Gemini or Groq.'),
      faq('“Too many requests” or 429', 'You hit the service’s rate limit. Wait a minute and try again, or use a paid plan.'),
      faq('“Model not found” or 404', 'The model name is wrong or not available to your key. Open the service’s model list and copy the exact id into the Model box.'),
      faq('Which one should I choose?', 'Free and easy: Google Gemini or Groq. Best answers: Anthropic Claude or OpenAI (paid). Many models with one key: OpenRouter.'),
      faq('Does Outerspace see my chats?', 'Messages go to the AI service you picked. If you sign in with Google, your chats are synced to your private account so they follow you across devices. API keys never leave your browser.')));
}
function phonePage() {
  const s = st.S(); const out = el('div', { class: 'note', role: 'status' }); const list = el('pre', { class: 'note', style: null });
  const ep = el('input', { value: s.endpoint, placeholder: 'https://your-phone.ts.net/mcp', autocomplete: 'off', spellcheck: 'false' });
  const tk = el('input', { type: 'password', value: s.token, autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste token from Outerspace Android app' });
  const eye = el('button', { class: 'ic-btn', type: 'button', title: 'Show or hide token', 'aria-label': 'Show or hide token', onclick: () => { tk.type = tk.type === 'password' ? 'text' : 'password'; } }, icon('eye', 'sm'));
  const tkF = el('label', { class: 'field keyrow' }, el('span', { text: 'Token' }), el('div', { class: 'keyline' }, tk, eye));
  const epHint = el('div', { class: 'note hintline', role: 'status' });
  const checkEp = () => {
    const v = ep.value.trim();
    epHint.textContent = '';
    if (!v) { epHint.textContent = 'Needs a public https:// URL (local 192.168.x.x or localhost addresses cannot be reached from the web).'; return true; }
    if (!/^https:\/\//i.test(v)) { epHint.textContent = '⚠ Endpoint must start with https:// (not http://).'; return false; }
    if (/^https:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(v)) {
      epHint.textContent = '⚠ Private Wi-Fi/localhost URLs will not work here. Use Tailscale Funnel or Cloudflare Tunnel.'; return false;
    }
    epHint.textContent = 'URL format looks good ✓';
    return true;
  };
  ep.addEventListener('input', checkEp);
  checkEp();
  const saveC = () => st.setS({ endpoint: ep.value.trim(), token: tk.value.trim() });
  const saveBtn = el('button', { class: 'btn', onclick: () => {
    if (!ep.value.trim() || !tk.value.trim()) { out.textContent = 'Please enter both the MCP endpoint URL and Token.'; toast('Enter endpoint and token'); return; }
    if (!checkEp()) { out.textContent = epHint.textContent; toast('Check endpoint URL'); ep.focus(); return; }
    saveC(); toast('Saved'); out.textContent = 'Saved ✓ Tap “Test connection” to verify your phone responds.';
  }, text: 'Save' });
  const test = el('button', { class: 'btn sec', onclick: async () => {
    if (!ep.value.trim() || !tk.value.trim()) { out.textContent = 'Please enter both the MCP endpoint URL and Token first.'; return; }
    if (!checkEp()) { out.textContent = epHint.textContent; return; }
    saveC(); out.textContent = 'Testing…';
    try { await phone('atlas_list_tasks', { limit: 1 }); out.textContent = 'Connected ✓ Outerspace on your phone answered.'; }
    catch (e) { out.textContent = 'Not connected: ' + e.message; }
  }, text: 'Test connection' });
  const recent = el('button', { class: 'btn sec', onclick: async () => {
    saveC(); list.textContent = 'Loading…';
    try { const j = await phone('atlas_list_tasks', { limit: 10 }); list.textContent = typeof j.data === 'string' ? j.data : JSON.stringify(j.data, null, 2); }
    catch (e) { list.textContent = e.message; }
  }, text: 'Recent tasks' });
  const disconnect = (s.endpoint || s.token) ? el('button', { class: 'btn danger', onclick: () => {
    ep.value = ''; tk.value = ''; saveC(); toast('Disconnected'); refresh();
  }, text: 'Disconnect' }) : null;
  const faq = (q, a) => el('details', { class: 'faq' }, el('summary', { text: q }), el('p', { text: a }));
  const statusPill = el('span', { class: 'pill ' + (st.phoneReady() ? 'ok' : ''), text: st.phoneReady() ? 'Configured' : 'Not set up' });

  return page('Phone control', '#/settings',
    el('div', { class: 'group guide' },
      el('div', { class: 'rowi' }, el('span', { class: 'tx' }, 'Connect your Android phone', el('small', { text: 'Let Outerspace open apps, tap, type, take photos, and run scheduled tasks on your phone.' })), statusPill),
      el('ol', { class: 'steps' },
        el('li', {}, 'Install the ', el('a', { href: '#/about', text: 'Outerspace Android app' }), ' (Android 11+) and turn on Accessibility permission when prompted.'),
        el('li', { text: 'On your phone, open Outerspace → Settings → Advanced → Connect a computer → MCP → Remote, and copy the Token.' }),
        el('li', { text: 'Expose your phone’s MCP port over a public https:// address (using Tailscale Funnel, Cloudflare Tunnel, or Outerspace Gateway).' }),
        el('li', { text: 'Paste the public https://.../mcp URL and Token below, tap Save, then tap Test connection.' }))),
    group('Step 1 · Connection details', field('MCP endpoint (https://.../mcp)', ep), tkF), epHint,
    el('div', { class: 'row', style: null }, saveBtn, test, recent, disconnect), out, list,
    group('Step 2 · Where chat messages go', seg([['auto', 'Automatic'], ['agent', 'Agent (tools)'], ['phone', 'Phone'], ['ask', 'AI chat']], s.mode, (v) => { st.setS({ mode: v }); refresh(); }),
      note('Automatic uses Phone when connected, or Agent mode when no phone is connected.')),
    group('Get the app', link('download', 'Download Outerspace APK', '', '#/about', 'Android 11+ · free · open source')),
    el('div', { class: 'group-title', text: 'What you can ask once connected' }),
    el('div', { class: 'group' },
      el('div', { class: 'rowi' }, el('span', { class: 'tx' }, '“Open the camera and take a photo”')),
      el('div', { class: 'rowi' }, el('span', { class: 'tx' }, '“Text Mom: I’m home”')),
      el('div', { class: 'rowi' }, el('span', { class: 'tx' }, '“Find my most recent screenshot”'))),
    el('div', { class: 'group-title', text: 'Troubleshooting & FAQ' }),
    el('div', { class: 'group' },
      faq('Why can’t I use 192.168.x.x or localhost?', 'This website runs on the internet, not on your local Wi-Fi. A public https:// tunnel (like Tailscale Funnel or Cloudflare Tunnel) securely forwards requests to your phone.'),
      faq('“The endpoint rejected the token”', 'Make sure you copied the exact Token from Outerspace Android → Settings → Advanced → Connect a computer → MCP → Remote with no extra spaces.'),
      faq('“Could not reach the endpoint”', 'Check that Remote MCP is turned ON in the Outerspace Android app, your tunnel is running, and the URL ends with /mcp.'),
      faq('“Sign in required” or 401 error', 'Phone commands go through this site’s secure proxy. Sign in with Google under Settings → Account, or enter an access code under Settings → Access & advanced.')));
}
function personaPage() {
  const s = st.S(); const ta = el('textarea', { rows: 5, value: s.personaText || '', placeholder: 'Describe how Outerspace should behave' });
  return page('Persona', '#/settings', group('Style', Object.entries(st.PERSONAS).map(([k, v]) => el('button', { class: 'rowi', onclick: () => { st.setS({ persona: k }); refresh(); } },
    el('span', { class: 'tx' }, v[0], el('small', { text: v[1] || 'Write your own instructions below' })), k === s.persona ? icon('check', 'sm') : null))),
    group('Custom instructions', field('Used when “Custom” is selected', ta)), el('div', { class: 'row', style: null }, el('button', { class: 'btn', onclick: () => { st.setS({ personaText: ta.value, persona: ta.value.trim() ? 'custom' : s.persona }); toast('Saved'); refresh(); }, text: 'Save' })));
}
const ACC = { Blue: '#0A7CFF', Indigo: '#5856D6', Purple: '#9B3FD9', Pink: '#E0306A', Teal: '#0A8F8A', Graphite: '#3A3A3C' };
function appearancePage() {
  const s = st.S();
  return page('Language & appearance', '#/settings',
    group('Theme', seg([['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], s.theme, (v) => { st.setS({ theme: v }); applyTheme(); refresh(); })),
    group('Accent', el('div', { class: 'swatches' }, Object.entries(ACC).map(([k, c]) => { const b = el('button', { class: 'sw' + (k === s.accent ? ' on' : ''), title: k, 'aria-label': k, onclick: () => { st.setS({ accent: k }); applyTheme(); refresh(); } }); b.style.setProperty('--c', c); return b; }))),
    group('Language', el('div', { class: 'rowi' }, el('span', { class: 'tx' }, 'Language', el('small', { text: 'Outerspace replies in the language you write in. The web interface is in English.' })))));
}
function memoryPage() {
  const mem = st.memory(); const sv = st.saved();
  const addMem = async () => { const t = await promptDialog('Add a memory', 'Something Outerspace should always know about you.', '', 'text', true); if (t) { mem.push({ id: uid(), text: t }); st.save(); refresh(); } };
  return page('Memory & skills', '#/settings',
    note('Memories are added to every AI chat so Outerspace knows your preferences. They stay in this browser.'),
    group('Memory', mem.length ? mem.map((m) => el('div', { class: 'rowi' }, el('span', { class: 'tx', text: m.text }), el('button', { class: 'ic-btn', title: 'Delete', onclick: () => { st.tomb(m.id); st.memory().splice(st.memory().findIndex((x) => x.id === m.id), 1); st.save(); refresh(); } }, icon('trash', 'sm')))) : el('div', { class: 'empty-note', text: 'No memories yet' }),
      el('button', { class: 'rowi', onclick: addMem }, el('span', { class: 'lead' }, icon('plus')), el('span', { class: 'tx', text: 'Add memory' }))),
    group('Saved tasks', link('bolt', 'Saved & scheduled tasks', String(sv.length || ''), '#/plans', 'Reusable prompts you can run on your phone')));
}
function taskForm(t) {
  return new Promise((res) => {
    const title = el('input', { value: t?.title || '', placeholder: 'e.g. Morning headlines' }); const goal = el('textarea', { rows: 3, value: t?.goal || '', placeholder: 'What should Outerspace do?' });
    const time = el('input', { type: 'time', value: t?.time || '' }); const days = (t?.days) || [0, 1, 2, 3, 4, 5, 6];
    const dayBtns = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((l, i) => { const b = el('button', { class: 'idea', type: 'button', text: l, 'aria-pressed': String(days.includes(i)) }); b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.className = on ? 'idea mode phone' : 'idea'; }); b.className = days.includes(i) ? 'idea mode phone' : 'idea'; return b; });
    const err = el('div', { class: 'note errline', hidden: true });
    const d = el('dialog', {}, el('div', { class: 'dlg-h', text: t ? 'Edit task' : 'New task' }), el('div', { class: 'dlg-b' }, field('Title', title), field('Goal', goal), field('Run at (optional)', time), el('div', { class: 'row', style: null }, dayBtns), err,
      el('div', { class: 'note', text: 'Scheduled tasks run on your phone while Outerspace is open in a browser tab.' })),
      el('div', { class: 'dlg-f' }, el('button', { class: 'btn sec', onclick: () => d.close('cancel'), text: 'Cancel' }), el('button', { class: 'btn', onclick: () => {
        if (!goal.value.trim()) { err.textContent = 'Please enter a goal for this task.'; err.hidden = false; goal.focus(); return; }
        d.close('ok');
      }, text: 'Save' })));
    d.addEventListener('close', () => { d.remove(); if (d.returnValue !== 'ok' || !goal.value.trim()) return res(null);
      res({ id: t?.id || uid(), title: title.value.trim() || goal.value.trim().slice(0, 30), goal: goal.value.trim(), time: time.value, days: dayBtns.map((b, i) => (b.getAttribute('aria-pressed') === 'true' ? i : -1)).filter((i) => i >= 0), last: t?.last || '' }); });
    document.body.append(d); d.showModal();
  });
}
function plansPage() {
  const rows = st.saved().map((t) => el('div', { class: 'rowi' }, el('span', { class: 'tx' }, t.title, el('small', { text: (t.time ? 'Daily at ' + t.time + ' · ' : '') + t.goal.slice(0, 80) })),
    el('button', { class: 'ic-btn', title: 'Run now', onclick: () => { if (!st.phoneReady()) { toast('Set up Phone control first'); location.hash = '#/phone'; return; } if (!st.current()) st.newChat(); runTask(st.current(), t.goal); location.hash = '#/chat'; } }, icon('play', 'sm')),
    el('button', { class: 'ic-btn', title: 'Edit', onclick: async () => { const n = await taskForm(t); if (n) { Object.assign(t, n); st.save(); refresh(); } } }, icon('edit', 'sm')),
    el('button', { class: 'ic-btn', title: 'Delete', onclick: async () => { if (await confirmDialog('Delete this task?', t.title)) { st.tomb(t.id); st.saved().splice(st.saved().indexOf(t), 1); st.save(); refresh(); } } }, icon('trash', 'sm'))));
  return page('Scheduled tasks', '#/chat', group('', rows.length ? rows : el('div', { class: 'empty-note', text: 'No saved tasks yet' }),
    el('button', { class: 'rowi', onclick: async () => { const n = await taskForm(null); if (n) { st.saved().push(n); st.save(); refresh(); } } }, el('span', { class: 'lead' }, icon('plus')), el('span', { class: 'tx', text: 'New task' }))),
    note('Saved tasks appear under “Saved tasks” in the chat + menu. Timed tasks run while this page is open in a tab and your phone is connected.'));
}
function usagePage() {
  const u = st.usage(); const days = []; for (let i = 6; i >= 0; i--) { const k = dayKey(Date.now() - i * 864e5); days.push([k, u[k] || { req: 0, in: 0, out: 0 }]); }
  const max = Math.max(1, ...days.map(([, d]) => d.in + d.out)); const t = days[6][1]; const est = Object.values(u).some((d) => d.est);
  const bars = el('div', { class: 'bars' }, days.map(([k, d]) => { const i = el('i'); i.style.setProperty('--h', Math.round(((d.in + d.out) / max) * 100) + '%'); return el('div', { class: 'bar' }, i, k.slice(8)); }));
  const n = (x) => (x >= 1000 ? (x / 1000).toFixed(1) + 'k' : String(x));
  return page('Usage', '#/settings', group('Today', el('div', { class: 'stat' }, el('div', {}, el('b', { text: String(t.req) }), el('span', { text: 'requests' })), el('div', {}, el('b', { text: n(t.in) }), el('span', { text: 'tokens in' })), el('div', {}, el('b', { text: n(t.out) }), el('span', { text: 'tokens out' })))),
    group('Last 7 days', bars), note(est ? 'Some counts are estimated from text length when the provider does not report tokens.' : 'Counts come from your provider.'));
}
function backupPage() {
  const file = el('input', { type: 'file', accept: 'application/json', hidden: true });
  file.addEventListener('change', async () => { const f = file.files[0]; if (!f) return; try { st.importAll(await f.text()); toast('Imported'); location.hash = '#/chat'; } catch (e) { toast(e.message); } });
  const dl = () => { const a = el('a', { href: URL.createObjectURL(new Blob([st.exportAll()], { type: 'application/json' })), download: 'outerspace-backup-' + dayKey() + '.json' }); document.body.append(a); a.click(); a.remove(); };
  return page('Backup & data', '#/settings', group('', el('button', { class: 'rowi', onclick: dl }, el('span', { class: 'lead' }, icon('download')), el('span', { class: 'tx' }, 'Export backup', el('small', { text: 'Chats, memories, tasks and settings. API key and token are not included.' }))),
    el('button', { class: 'rowi', onclick: () => file.click() }, el('span', { class: 'lead' }, icon('upload')), el('span', { class: 'tx', text: 'Import backup' })), file),
    group('Auto-archive chats', seg([[0, 'Off'], [7, '7 days'], [30, '30 days'], [90, '90 days']], st.S().autoArchiveDays, (v) => { st.setS({ autoArchiveDays: v }); refresh(); })),
    group('', el('button', { class: 'rowi bad', onclick: async () => { if (await confirmDialog('Delete all data?', 'Chats, memories, tasks, keys and settings in this browser will be removed.', 'Delete everything')) { st.wipe(); applyTheme(); location.hash = '#/welcome'; } } }, el('span', { class: 'tx', text: 'Delete all data' }))));
}
function advancedPage() {
  const s = st.S(); const code = el('input', { type: 'password', value: s.accessCode, autocomplete: 'off', placeholder: 'Only if the server requires one' });
  return page('Access & advanced', '#/settings', group('Access code', field('Server access code', code)), el('div', { class: 'row', style: null }, el('button', { class: 'btn', onclick: () => { st.setS({ accessCode: code.value.trim() }); toast('Saved'); }, text: 'Save' })),
    group('Tasks', toggle('Keep task details', 'Show the raw details Outerspace returns for finished tasks', s.keepRunDetails, (v) => st.setS({ keepRunDetails: v }))),
    note('Outerspace web stores everything in this browser only. API keys stay in your browser; built-in providers connect directly, while Outerspace Mini, custom URLs, and phone tasks use this site’s server.'));
}
function aboutPage() {
  return page('About Outerspace', '#/settings', el('div', { class: 'hero' }, el('div', { class: 'logo big', text: 'O' }), el('h1', { text: 'Outerspace' }), el('p', { text: 'Free, privacy-first AI agent for web search, PDFs, files & Android automation' })),
    group('', el('button', { class: 'rowi', onclick: shareOuterspace }, el('span', { class: 'lead' }, icon('globe')), el('span', { class: 'tx' }, 'Share Outerspace', el('small', { text: 'Copy link to invite friends' }))),
      link('sparkle', 'View welcome showcase', '', '#/welcome'),
      el('a', { class: 'rowi', href: REPO + '/releases/latest', target: '_blank', rel: 'noopener' }, el('span', { class: 'lead' }, icon('download')), el('span', { class: 'tx' }, 'Download the Android app', el('small', { text: 'Latest APK on GitHub' }))),
      el('a', { class: 'rowi', href: REPO, target: '_blank', rel: 'noopener' }, el('span', { class: 'lead' }, icon('book')), el('span', { class: 'tx', text: 'Source code' }))),
    note('The Outerspace Android app is a renamed fork of the open-source Mika project by wangzan101, released under the Apache License 2.0. All credit for the original work goes to its author.'),
    group('', el('a', { class: 'rowi', href: 'https://github.com/wangzan101/Mika', target: '_blank', rel: 'noopener' }, el('span', { class: 'tx', text: 'Original project: Mika' }), el('span', { class: 'chev' }, icon('chevR', 'sm')))));
}
const legal = () => el('div', { class: 'note' }, el('a', { href: '/privacy.html', target: '_blank', rel: 'noopener', text: 'Privacy policy' }), ' · ', el('a', { href: '/terms.html', target: '_blank', rel: 'noopener', text: 'Terms' }));
function googleBtn() {
  if (!auth.configured() || auth.user()) return null;
  return el('div', { class: 'row' }, el('button', { class: 'gbtn', onclick: () => auth.signInGoogle().catch((e) => toast(e.message)) }, el('span', { class: 'gbadge', text: 'G' }), 'Continue with Google'));
}
function accountPage() {
  const u = auth.user(); const s = auth.syncStatus();
  if (!auth.configured()) return page('Account', '#/settings', note('Google sign-in is not set up on this server yet.'));
  if (!u) return page('Account', '#/settings', el('div', { class: 'hero' }, el('div', { class: 'logo big', text: 'O' }), el('h1', { text: 'Sign in to Outerspace' }), el('p', { text: 'Keep your chats, memory and saved tasks on every device.' })),
    googleBtn(), note('Anyone with a Google account can sign in. Only chats, memory, saved tasks and preferences are synced. API keys and phone tokens stay in this browser.'), legal());
  const label = { idle: 'Not synced yet', syncing: 'Syncing…', synced: 'Up to date', error: 'Sync problem' }[s.status] || '';
  return page('Account', '#/settings', group('', el('div', { class: 'rowi' }, el('span', { class: 'lead' }, icon('user')), el('span', { class: 'tx' }, u.name, el('small', { text: u.email })))),
    group('Sync', el('div', { class: 'rowi' }, el('span', { class: 'tx' }, label, s.error ? el('small', { text: s.error }) : null)), el('button', { class: 'rowi', onclick: () => auth.syncNow() }, el('span', { class: 'tx', text: 'Sync now' }))),
    group('', el('button', { class: 'rowi', onclick: async () => { if (await confirmDialog('Sign out?', 'Your chats stay on this device and stop syncing until you sign in again.', 'Sign out', false)) { await auth.signOut(); refresh(); } } }, el('span', { class: 'tx', text: 'Sign out' }))),
    note('Only chats, memory, saved tasks and preferences are synced. API keys and phone tokens stay in this browser.'), legal());
}
let pdfDraft = { title: '', text: '' };
function pdfPage() {
  const title = el('input', { placeholder: 'Document title (optional)', value: pdfDraft.title, autocomplete: 'off' });
  const ta = el('textarea', { rows: 12, spellcheck: 'false', placeholder: '# My document\n\nWrite or paste text here. Markdown works: # headings, - lists, **bold**, tables and code blocks.' }); ta.value = pdfDraft.text;
  const prev = el('div', { class: 'pdfprev' }); const out = el('div', { class: 'note', role: 'status' });
  const paint = () => { pdfDraft = { title: title.value, text: ta.value }; prev.replaceChildren(ta.value.trim() ? md(ta.value) : el('div', { class: 'empty-note', text: 'Your preview appears here' })); };
  ta.addEventListener('input', paint); title.addEventListener('input', paint); paint();
  const make = el('button', { class: 'btn', onclick: async () => {
    if (!ta.value.trim()) { out.textContent = 'Write something first, or ask the AI above.'; return; }
    out.textContent = 'Creating PDF…';
    try { const r = await markdownToPdf(ta.value, { title: title.value.trim() || titleFrom(ta.value) }); download(r.blob, fileName(r.title)); out.textContent = `Done. ${r.pages} page${r.pages > 1 ? 's' : ''}, saved as ${fileName(r.title)}`; } catch (e) { out.textContent = 'Could not create the PDF: ' + e.message; }
  } }, icon('download', 'sm'), 'Download PDF');
  const ai = el('input', { placeholder: 'e.g. A one-page study plan for CEH exam', autocomplete: 'off' });
  const aiBtn = el('button', { class: 'btn sec', onclick: async () => {
    if (!ai.value.trim()) return; if (!st.S().apiKey) { toast('Add your AI key first'); location.hash = '#/settings/model'; return; }
    aiBtn.disabled = true; out.textContent = 'Writing…';
    try { const r = await askModel([{ role: 'user', text: ai.value.trim() }], PDF_REQUEST_HINT); ta.value = r; paint(); out.textContent = 'Draft ready. Edit it if you like, then tap Download PDF.'; } catch (e) { out.textContent = e.message; }
    aiBtn.disabled = false;
  } }, 'Write with AI');
  return page('PDF maker', '#/chat',
    note('Write or paste your text, or let the AI draft it, then download it as a PDF. It is made right here in your browser.'),
    group('Ask the AI to write it', field('What should the document be about?', ai)), el('div', { class: 'row' }, aiBtn),
    group('Your document', field('Title', title), field('Content (Markdown)', ta)), el('div', { class: 'row' }, make), out,
    el('div', { class: 'group-title', text: 'Preview' }), el('div', { class: 'group pdfprevwrap' }, prev));
}
const PAGES = { pdf: pdfPage, account: accountPage, keyhelp: keyHelpPage, welcome, settings, 'settings/model': modelPage, phone: phonePage, persona: personaPage, appearance: appearancePage, memory: memoryPage, plans: plansPage, usage: usagePage, backup: backupPage, advanced: advancedPage, about: aboutPage };
export const renderPage = (name, openDrawer) => (PAGES[name] ? PAGES[name](openDrawer) : null);

