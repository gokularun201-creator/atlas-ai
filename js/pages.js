import { el, icon, uid, dayKey } from './util.js';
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
  return el('div', { class: 'page' }, el('div', { class: 'topbar' }, el('button', { class: 'ic-btn', 'aria-label': 'Back', onclick: () => { location.hash = back; } }, icon('back')), el('div', { class: 'title', text: title }), el('span', { class: 'ic-btn' })),
    el('div', { class: 'body' }, el('div', { class: 'inner' }, content.flat())));
}
const seg = (opts, cur, onPick) => el('div', { class: 'seg' }, opts.map(([v, l]) => el('button', { class: v === cur ? 'on' : '', onclick: () => onPick(v), text: l })));

// ---------- pages ----------
function welcome() {
  const feat = (ic, t, b) => el('div', { class: 'rowi' }, el('span', { class: 'lead' }, icon(ic)), el('span', { class: 'tx' }, t, el('small', { text: b })));
  return el('div', { class: 'page' }, el('div', { class: 'body' }, el('div', { class: 'inner' },
    el('div', { class: 'hero' }, el('div', { class: 'logo big', text: 'A' }), el('h1', { text: 'Hi, I’m Atlas' }), el('p', { text: 'Your personal assistant on your phone.\nTell me what to do and I’ll get it done in the background.' })),
    el('div', { class: 'group' }, feat('phone', 'Use apps', 'Taps, types and scrolls on a background screen, leaving yours free'), feat('globe', 'Browse the web', 'Read pages, compare prices and look things up'),
      feat('folder', 'Work with files', 'Spreadsheets, PDFs and data, computed and organized'), feat('clock', 'Do it on schedule', 'Daily, weekly, or at a time you choose')),
    note('Before you start: add an AI model key, and connect your phone if you want tasks to run on it. About 3 minutes.'),
    googleBtn(),
    el('div', { class: 'row', style: null }, el('button', { class: 'btn', onclick: () => { st.setS({ onboarded: true }); location.hash = '#/settings/model'; }, text: 'Get started' }),
      el('button', { class: 'btn sec', onclick: () => { st.setS({ onboarded: true }); location.hash = '#/chat'; }, text: 'Skip for now' })))));
}
function settings() {
  const s = st.S();
  return page('Settings', '#/chat',
    group('', link('user', 'Account', auth.user() ? auth.user().email : (auth.configured() ? 'Sign in' : 'Off'), '#/account')),
    group('', link('cpu', 'Model', s.apiKey ? s.model : 'Not set', '#/settings/model')),
    group('Capabilities', link('phone', 'Phone control', st.phoneReady() ? 'Connected' : 'Not set', '#/phone'), link('clock', 'Scheduled tasks', String(st.saved().length || ''), '#/plans')),
    group('Preferences', link('user', 'Persona', st.PERSONAS[s.persona]?.[0], '#/persona'), link('globe', 'Language & appearance', s.theme === 'system' ? 'System' : s.theme === 'dark' ? 'Dark' : 'Light', '#/appearance'), link('bulb', 'Memory & skills', String(st.memory().length || ''), '#/memory')),
    group('Data', link('chart', 'Usage', '', '#/usage'), link('db', 'Backup & data', '', '#/backup')),
    group('Advanced', link('shield', 'Access & advanced', '', '#/advanced')),
    group('', link('info', 'About Atlas', 'Web 1.0', '#/about')));
}
const SUGGEST = { gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'], anthropic: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'], openai: ['gpt-4o-mini', 'gpt-4o'], openrouter: ['openrouter/auto'], groq: ['llama-3.3-70b-versatile'], apinex: ['free/deepseek-v4.1-flash', 'free/gpt-6-luna'], custom: [] };
function modelPage() {
  const s = st.S(); const out = el('div', { class: 'note', role: 'status' });
  const prov = el('select', {}, Object.entries(st.PROVIDERS).map(([k, v]) => el('option', { value: k, text: v[0], selected: k === s.provider })));
  const dl = el('datalist', { id: 'models' }); const model = el('input', { value: s.model, list: 'models', autocomplete: 'off', placeholder: 'Model id' });
  const base = el('input', { value: s.baseUrl, placeholder: 'https://example.com/v1', autocomplete: 'off' }); const baseF = field('Base URL (https)', base);
  const key = el('input', { type: 'password', value: s.apiKey, autocomplete: 'off', placeholder: 'Stored only in this browser' });
  const fillSug = () => { dl.replaceChildren(...(SUGGEST[prov.value] || []).map((m) => el('option', { value: m }))); baseF.hidden = prov.value !== 'custom'; };
  prov.addEventListener('change', () => { model.value = st.PROVIDERS[prov.value][1]; fillSug(); });
  fillSug();
  const saveAll = () => st.setS({ provider: prov.value, model: model.value.trim(), baseUrl: base.value.trim(), apiKey: key.value.trim() });
  const test = el('button', { class: 'btn sec', onclick: async () => { saveAll(); out.textContent = 'Testing…'; try { const r = await askModel([{ role: 'user', text: 'Reply with the single word: ready' }]); out.textContent = 'Works ✓  Model replied: ' + r.slice(0, 80); } catch (e) { out.textContent = 'Failed: ' + e.message; } }, text: 'Test model' });
  return page('Model', '#/settings', group('Provider', field('Provider', prov), field('Model', model), dl, baseF, field('API key', key)),
    note('Your key stays in this browser and is sent only with each request, through this site’s server, to the provider you choose.'),
    el('div', { class: 'row', style: null }, el('button', { class: 'btn', onclick: () => { saveAll(); toast('Saved'); location.hash = '#/chat'; }, text: 'Save' }), test), out);
}
function phonePage() {
  const s = st.S(); const out = el('div', { class: 'note', role: 'status' }); const list = el('pre', { class: 'note', style: null });
  const ep = el('input', { value: s.endpoint, placeholder: 'https://your-gateway.example.com/mcp', autocomplete: 'off' });
  const tk = el('input', { type: 'password', value: s.token, autocomplete: 'off', placeholder: 'Stored only in this browser' });
  const saveC = () => st.setS({ endpoint: ep.value.trim(), token: tk.value.trim() });
  const test = el('button', { class: 'btn', onclick: async () => { saveC(); out.textContent = 'Testing…'; try { await phone('atlas_list_tasks', { limit: 1 }); out.textContent = 'Connected ✓ Atlas on your phone answered.'; } catch (e) { out.textContent = 'Not connected: ' + e.message; } }, text: 'Test connection' });
  const recent = el('button', { class: 'btn sec', onclick: async () => { saveC(); try { const j = await phone('atlas_list_tasks', { limit: 10 }); list.textContent = typeof j.data === 'string' ? j.data : JSON.stringify(j.data, null, 2); } catch (e) { list.textContent = e.message; } }, text: 'Recent tasks' });
  return page('Phone control', '#/settings',
    note('Run tasks on the Atlas Android app from here. On your phone: Settings → Advanced → Connect a computer → MCP → Remote. Atlas answers on a private address, so this site needs a public https address in front of it: Atlas’s self-hosted gateway, or a tunnel such as Tailscale Funnel or Cloudflare Tunnel.'),
    group('Connection', field('MCP endpoint', ep), field('Token', tk)), el('div', { class: 'row', style: null }, test, recent), out, list,
    group('Messages in chat go to', seg([['auto', 'Automatic'], ['phone', 'Phone'], ['ask', 'AI model']], s.mode, (v) => { st.setS({ mode: v }); refresh(); })),
    group('Get the app', link('download', 'Download Atlas APK', '', '#/about', 'Android 11+ · free · open source')));
}
function personaPage() {
  const s = st.S(); const ta = el('textarea', { rows: 5, value: s.personaText || '', placeholder: 'Describe how Atlas should behave' });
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
    group('Language', el('div', { class: 'rowi' }, el('span', { class: 'tx' }, 'Language', el('small', { text: 'Atlas replies in the language you write in. The web interface is in English.' })))));
}
function memoryPage() {
  const mem = st.memory(); const sv = st.saved();
  const addMem = async () => { const t = await promptDialog('Add a memory', 'Something Atlas should always know about you.', '', 'text', true); if (t) { mem.push({ id: uid(), text: t }); st.save(); refresh(); } };
  return page('Memory & skills', '#/settings',
    note('Memories are added to every AI chat so Atlas knows your preferences. They stay in this browser.'),
    group('Memory', mem.length ? mem.map((m) => el('div', { class: 'rowi' }, el('span', { class: 'tx', text: m.text }), el('button', { class: 'ic-btn', title: 'Delete', onclick: () => { st.tomb(m.id); st.memory().splice(st.memory().findIndex((x) => x.id === m.id), 1); st.save(); refresh(); } }, icon('trash', 'sm')))) : el('div', { class: 'empty-note', text: 'No memories yet' }),
      el('button', { class: 'rowi', onclick: addMem }, el('span', { class: 'lead' }, icon('plus')), el('span', { class: 'tx', text: 'Add memory' }))),
    group('Saved tasks', link('bolt', 'Saved & scheduled tasks', String(sv.length || ''), '#/plans', 'Reusable prompts you can run on your phone')));
}
function taskForm(t) {
  return new Promise((res) => {
    const title = el('input', { value: t?.title || '', placeholder: 'e.g. Morning headlines' }); const goal = el('textarea', { rows: 3, value: t?.goal || '', placeholder: 'What should Atlas do?' });
    const time = el('input', { type: 'time', value: t?.time || '' }); const days = (t?.days) || [0, 1, 2, 3, 4, 5, 6];
    const dayBtns = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((l, i) => { const b = el('button', { class: 'idea', type: 'button', text: l, 'aria-pressed': String(days.includes(i)) }); b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.className = on ? 'idea mode phone' : 'idea'; }); b.className = days.includes(i) ? 'idea mode phone' : 'idea'; return b; });
    const d = el('dialog', {}, el('div', { class: 'dlg-h', text: t ? 'Edit task' : 'New task' }), el('div', { class: 'dlg-b' }, field('Title', title), field('Goal', goal), field('Run at (optional)', time), el('div', { class: 'row', style: null }, dayBtns),
      el('div', { class: 'note', text: 'Scheduled tasks run on your phone while Atlas is open in a browser tab.' })),
      el('div', { class: 'dlg-f' }, el('button', { class: 'btn sec', onclick: () => d.close('cancel'), text: 'Cancel' }), el('button', { class: 'btn', onclick: () => d.close('ok'), text: 'Save' })));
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
  const dl = () => { const a = el('a', { href: URL.createObjectURL(new Blob([st.exportAll()], { type: 'application/json' })), download: 'atlas-backup-' + dayKey() + '.json' }); document.body.append(a); a.click(); a.remove(); };
  return page('Backup & data', '#/settings', group('', el('button', { class: 'rowi', onclick: dl }, el('span', { class: 'lead' }, icon('download')), el('span', { class: 'tx' }, 'Export backup', el('small', { text: 'Chats, memories, tasks and settings. API key and token are not included.' }))),
    el('button', { class: 'rowi', onclick: () => file.click() }, el('span', { class: 'lead' }, icon('upload')), el('span', { class: 'tx', text: 'Import backup' })), file),
    group('Auto-archive chats', seg([[0, 'Off'], [7, '7 days'], [30, '30 days'], [90, '90 days']], st.S().autoArchiveDays, (v) => { st.setS({ autoArchiveDays: v }); refresh(); })),
    group('', el('button', { class: 'rowi', onclick: async () => { if (await confirmDialog('Delete all data?', 'Chats, memories, tasks, keys and settings in this browser will be removed.', 'Delete everything')) { st.wipe(); applyTheme(); location.hash = '#/welcome'; } } }, el('span', { class: 'tx', text: 'Delete all data' }))));
}
function advancedPage() {
  const s = st.S(); const code = el('input', { type: 'password', value: s.accessCode, autocomplete: 'off', placeholder: 'Only if the server requires one' });
  return page('Access & advanced', '#/settings', group('Access code', field('Server access code', code)), el('div', { class: 'row', style: null }, el('button', { class: 'btn', onclick: () => { st.setS({ accessCode: code.value.trim() }); toast('Saved'); }, text: 'Save' })),
    group('Tasks', toggle('Keep task details', 'Show the raw details Atlas returns for finished tasks', s.keepRunDetails, (v) => st.setS({ keepRunDetails: v }))),
    note('Atlas web stores everything in this browser only. Nothing is sent anywhere except your AI provider (through this site’s server) and your phone endpoint.'));
}
function aboutPage() {
  return page('About Atlas', '#/settings', el('div', { class: 'hero' }, el('div', { class: 'logo big', text: 'A' }), el('h1', { text: 'Atlas' }), el('p', { text: 'Web 1.0 · the browser companion for the Atlas Android agent' })),
    group('', el('a', { class: 'rowi', href: REPO + '/releases/latest', target: '_blank', rel: 'noopener' }, el('span', { class: 'lead' }, icon('download')), el('span', { class: 'tx' }, 'Download the Android app', el('small', { text: 'Latest APK on GitHub' }))),
      el('a', { class: 'rowi', href: REPO, target: '_blank', rel: 'noopener' }, el('span', { class: 'lead' }, icon('book')), el('span', { class: 'tx', text: 'Source code' }))),
    note('The Atlas Android app is a renamed fork of the open-source Mika project by wangzan101, released under the Apache License 2.0. All credit for the original work goes to its author.'),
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
  if (!u) return page('Account', '#/settings', el('div', { class: 'hero' }, el('div', { class: 'logo big', text: 'A' }), el('h1', { text: 'Sign in to Atlas' }), el('p', { text: 'Keep your chats, memory and saved tasks on every device.' })),
    googleBtn(), note('Anyone with a Google account can sign in. Only chats, memory, saved tasks and preferences are synced. API keys and phone tokens stay in this browser.'), legal());
  const label = { idle: 'Not synced yet', syncing: 'Syncing…', synced: 'Up to date', error: 'Sync problem' }[s.status] || '';
  return page('Account', '#/settings', group('', el('div', { class: 'rowi' }, el('span', { class: 'lead' }, icon('user')), el('span', { class: 'tx' }, u.name, el('small', { text: u.email })))),
    group('Sync', el('div', { class: 'rowi' }, el('span', { class: 'tx' }, label, s.error ? el('small', { text: s.error }) : null)), el('button', { class: 'rowi', onclick: () => auth.syncNow() }, el('span', { class: 'tx', text: 'Sync now' }))),
    group('', el('button', { class: 'rowi', onclick: async () => { if (await confirmDialog('Sign out?', 'Your chats stay on this device and stop syncing until you sign in again.', 'Sign out', false)) { await auth.signOut(); refresh(); } } }, el('span', { class: 'tx', text: 'Sign out' }))),
    note('Only chats, memory, saved tasks and preferences are synced. API keys and phone tokens stay in this browser.'), legal());
}
const PAGES = { account: accountPage, welcome, settings, 'settings/model': modelPage, phone: phonePage, persona: personaPage, appearance: appearancePage, memory: memoryPage, plans: plansPage, usage: usagePage, backup: backupPage, advanced: advancedPage, about: aboutPage };
export const renderPage = (name) => (PAGES[name] ? PAGES[name]() : null);
