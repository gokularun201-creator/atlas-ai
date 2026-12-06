import { uid, dayKey } from './util.js';

const KEY = 'atlas.web.v2';
const DEFAULTS = {
  onboarded: false, provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '', baseUrl: '', theme: 'system', accent: 'Blue',
  persona: 'default', personaText: '', endpoint: '', token: '', accessCode: '', mode: 'auto', autoArchiveDays: 0, keepRunDetails: true,
};
export const PERSONAS = {
  default: ['Atlas', 'You are Atlas, a capable personal assistant. Be concise, accurate and practical.'],
  friendly: ['Friendly', 'You are Atlas, a warm and friendly assistant. Keep answers short, encouraging and easy to follow.'],
  expert: ['Expert', 'You are Atlas, a precise technical expert. Give direct, well-structured answers and state assumptions.'],
  coach: ['Coach', 'You are Atlas, a supportive coach. Ask one clarifying question when useful and suggest small next steps.'],
  custom: ['Custom', ''],
};
export const PROVIDERS = {
  gemini: ['Google Gemini', 'gemini-2.5-flash'], anthropic: ['Anthropic', 'claude-sonnet-5-5'], openai: ['OpenAI', 'gpt-4o-mini'],
  openrouter: ['OpenRouter', 'openrouter/auto'], groq: ['Groq', 'llama-3.3-70b-versatile'], apinex: ['APInex', 'free/deepseek-v4.1-flash'],
  custom: ['OpenAI-compatible (custom URL)', ''],
};

let data = { settings: { ...DEFAULTS }, chats: [], memory: [], saved: [], usage: {}, current: null };
const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const ENUM = { theme: ['system', 'light', 'dark'], accent: ['Blue', 'Indigo', 'Purple', 'Pink', 'Teal', 'Graphite'], mode: ['auto', 'phone', 'ask'] };
function clean(set) {
  for (const [k, ok] of Object.entries(ENUM)) if (!ok.includes(set[k])) set[k] = DEFAULTS[k];
  if (!(set.provider in PROVIDERS)) set.provider = DEFAULTS.provider;
  if (!(set.persona in PERSONAS)) set.persona = DEFAULTS.persona;
  if (![0, 7, 30, 90].includes(set.autoArchiveDays)) set.autoArchiveDays = 0;
  for (const k of ['model', 'apiKey', 'baseUrl', 'personaText', 'endpoint', 'token', 'accessCode']) if (typeof set[k] !== 'string') set[k] = '';
  return set;
}
export function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw); data = { ...data, ...d, settings: clean({ ...DEFAULTS, ...(d.settings || {}) }) }; } } catch (e) { /* empty or blocked */ }
  prune();
}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage full or blocked */ }
  subs.forEach((f) => f());
}
export const S = () => data.settings;
export const setS = (patch) => { Object.assign(data.settings, patch); save(); };
export const chats = () => data.chats;
export const memory = () => data.memory;
export const saved = () => data.saved;
export const usage = () => data.usage;
export const exportAll = () => JSON.stringify({ app: 'atlas-web', version: 2, exportedAt: new Date().toISOString(), ...data, settings: { ...data.settings, apiKey: '', token: '', accessCode: '' } }, null, 2);
export function importAll(text) {
  const d = JSON.parse(text);
  if (d.app !== 'atlas-web') throw new Error('This is not an Atlas export file.');
  const keep = { apiKey: data.settings.apiKey, token: data.settings.token, accessCode: data.settings.accessCode };
  data = { ...data, chats: d.chats || [], memory: d.memory || [], saved: d.saved || [], usage: d.usage || {}, settings: clean({ ...DEFAULTS, ...(d.settings || {}), ...keep }) };
  save();
}
export function wipe() { data = { settings: { ...DEFAULTS }, chats: [], memory: [], saved: [], usage: {}, current: null }; save(); }

// ---- chats ----
export function newChat() { const c = { id: uid(), title: 'New chat', pinned: false, archived: false, updated: Date.now(), messages: [] }; data.chats.unshift(c); data.current = c.id; save(); return c; }
export const getChat = (id) => data.chats.find((c) => c.id === id);
export const current = () => getChat(data.current);
export const setCurrent = (id) => { data.current = id; save(); };
export function addMsg(chat, m) { const msg = { id: uid(), ts: Date.now(), ...m }; chat.messages.push(msg); chat.updated = Date.now(); if (chat.title === 'New chat' && m.role === 'user') chat.title = m.text.replace(/\s+/g, ' ').slice(0, 48) || 'New chat'; save(); return msg; }
export function deleteChat(id) { data.chats = data.chats.filter((c) => c.id !== id); if (data.current === id) data.current = null; save(); }
function prune() {
  const days = data.settings.autoArchiveDays;
  if (days > 0) for (const c of data.chats) if (!c.pinned && Date.now() - c.updated > days * 864e5) c.archived = true;
  if (data.chats.length > 200) data.chats = data.chats.slice(0, 200);
}

// ---- usage (estimated from characters when the provider does not report tokens) ----
export function addUsage(inTok, outTok, est) {
  const k = dayKey(); const u = data.usage[k] || { req: 0, in: 0, out: 0, est: false };
  u.req += 1; u.in += inTok || 0; u.out += outTok || 0; u.est = u.est || !!est; data.usage[k] = u;
  const keys = Object.keys(data.usage).sort(); while (keys.length > 60) delete data.usage[keys.shift()];
  save();
}
export function systemPrompt() {
  const s = data.settings;
  const base = s.persona === 'custom' ? (s.personaText || PERSONAS.default[1]) : (PERSONAS[s.persona] || PERSONAS.default)[1];
  const mem = data.memory.map((m) => '- ' + m.text).join('\n');
  return mem ? base + '\n\nThings to remember about the user:\n' + mem : base;
}
export const phoneReady = () => !!(data.settings.endpoint && data.settings.token);
