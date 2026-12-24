import { uid, dayKey } from './util.js';

const BASE_KEY = 'atlas.web.v2';
const LEGACY_MIGRATED_KEY = 'atlas.migrated.v2';
let activeKey = `${BASE_KEY}:anon`;
const keyFor = (uid) => (uid ? `${BASE_KEY}:u:${uid}` : `${BASE_KEY}:anon`);
const DEFAULTS = {
  onboarded: false, provider: 'mini', model: 'atlas-mini', apiKey: '', baseUrl: '', keys: {}, models: {}, theme: 'system', accent: 'Blue',
  persona: 'default', personaText: '', endpoint: '', token: '', accessCode: '', mode: 'auto', autoArchiveDays: 0, keepRunDetails: true,
};
const freshData = () => ({ settings: { ...DEFAULTS, keys: {}, models: {} }, chats: [], memory: [], saved: [], usage: {}, current: null, deleted: {}, modified: 0, syncedAt: 0 });
export const PERSONAS = {
  default: ['Outerspace', 'You are Outerspace, a capable personal assistant. Be concise, accurate and practical.'],
  friendly: ['Friendly', 'You are Outerspace, a warm and friendly assistant. Keep answers short, encouraging and easy to follow.'],
  expert: ['Expert', 'You are Outerspace, a precise technical expert. Give direct, well-structured answers and state assumptions.'],
  coach: ['Coach', 'You are Outerspace, a supportive coach. Ask one clarifying question when useful and suggest small next steps.'],
  custom: ['Custom', ''],
};
export const PROVIDERS = {
  gemini: ['Google Gemini', 'gemini-2.5-flash'], anthropic: ['Anthropic', 'claude-sonnet-4-5'], openai: ['OpenAI', 'gpt-4o-mini'],
  openrouter: ['OpenRouter', 'openrouter/free'], groq: ['Groq', 'qwen/qwen3.8-27b'], outerspace: ['Outerspace', 'mini-outerspace'], apinex: ['APInex', 'free/deepseek-v4.1-flash'],
  custom: ['OpenAI-compatible (custom URL)', ''],
};
export const SUGGEST = {
  mini: ['atlas-mini'],
  gemini: ['gemini-2.5-flash', 'gemini-3.8-flash'],
  anthropic: ['claude-sonnet-4-5', 'claude-opus-4-5', 'claude-haiku-4-5'],
  openai: ['gpt-4o-mini', 'gpt-4o'],
  openrouter: ['openrouter/free', 'openrouter/auto'],
  groq: ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
  outerspace: ['mini-outerspace'],
  apinex: ['free/deepseek-v4.1-flash', 'free/gpt-6-luna'],
  custom: [],
};

let data = freshData();
const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const ENUM = { theme: ['system', 'light', 'dark'], accent: ['Blue', 'Indigo', 'Purple', 'Pink', 'Teal', 'Graphite'], mode: ['auto', 'agent', 'phone', 'ask'] };
function clean(set) {
  for (const [k, ok] of Object.entries(ENUM)) if (!ok.includes(set[k])) set[k] = DEFAULTS[k];
  if (!(set.provider in PROVIDERS)) set.provider = DEFAULTS.provider;
  if (!(set.persona in PERSONAS)) set.persona = DEFAULTS.persona;
  if (![0, 7, 30, 90].includes(set.autoArchiveDays)) set.autoArchiveDays = 0;
  for (const k of ['model', 'apiKey', 'baseUrl', 'personaText', 'endpoint', 'token', 'accessCode']) if (typeof set[k] !== 'string') set[k] = '';
  if (!set.keys || typeof set.keys !== 'object' || Array.isArray(set.keys)) set.keys = {};
  if (!set.models || typeof set.models !== 'object' || Array.isArray(set.models)) set.models = {};
  if (set.apiKey && !set.keys[set.provider]) set.keys[set.provider] = set.apiKey;
  if (set.model && !set.models[set.provider]) set.models[set.provider] = set.model;
  return set;
}
export function load(uid = null) {
  activeKey = keyFor(uid);
  data = freshData();
  try {
    let raw = localStorage.getItem(activeKey);
    if (!raw && uid && !localStorage.getItem(LEGACY_MIGRATED_KEY)) {
      const legacy = localStorage.getItem(BASE_KEY);
      if (legacy) {
        raw = legacy;
        localStorage.setItem(activeKey, legacy);
        localStorage.removeItem(BASE_KEY);
        localStorage.setItem(LEGACY_MIGRATED_KEY, uid);
      }
    } else if (!uid && !localStorage.getItem(LEGACY_MIGRATED_KEY) && localStorage.getItem(BASE_KEY)) {
      localStorage.removeItem(BASE_KEY);
      localStorage.setItem(LEGACY_MIGRATED_KEY, 'cleared');
    }
    if (raw) {
      const d = JSON.parse(raw);
      data = { ...freshData(), ...d, settings: clean({ ...DEFAULTS, keys: {}, models: {}, ...(d.settings || {}) }) };
    }
  } catch (e) { /* empty or blocked */ }
  data.current = null;
  prune();
  subs.forEach((f) => f());
}
export function switchAccount(uid) {
  load(uid || null);
}
function persist() {
  try { localStorage.setItem(activeKey, JSON.stringify(data)); } catch (e) { /* storage full or blocked */ }
  subs.forEach((f) => f());
}
export function save() { data.modified = Date.now(); persist(); }
const PREF_KEYS = ['theme', 'accent', 'persona', 'personaText', 'mode', 'provider', 'model', 'baseUrl', 'autoArchiveDays', 'keepRunDetails'];
export function snapshot() {
  const prefs = {}; for (const k of PREF_KEYS) prefs[k] = data.settings[k];
  return JSON.parse(JSON.stringify({ chats: data.chats, memory: data.memory, saved: data.saved, usage: data.usage, deleted: data.deleted, prefs, modified: data.modified }));
}
export function applySnapshot(x) {
  data.chats = x.chats || []; data.memory = x.memory || []; data.saved = x.saved || []; data.usage = x.usage || {}; data.deleted = x.deleted || {};
  data.modified = x.modified || data.modified; clean(Object.assign(data.settings, x.prefs || {}));
  if (data.current && !getChat(data.current)) data.current = null;
  persist();
}
export const dirty = () => data.modified > (data.syncedAt || 0);
export function markSynced() { data.syncedAt = data.modified; try { localStorage.setItem(activeKey, JSON.stringify(data)); } catch (e) { /* ignore */ } }
export const tomb = (id) => { data.deleted[id] = Date.now(); };
export const S = () => data.settings;
export const setS = (patch) => {
  Object.assign(data.settings, patch);
  const p = data.settings.provider;
  if ('apiKey' in patch && p) data.settings.keys = { ...data.settings.keys, [p]: data.settings.apiKey };
  if ('model' in patch && p && data.settings.model) data.settings.models = { ...data.settings.models, [p]: data.settings.model };
  save();
};
export const chats = () => data.chats;
export const memory = () => data.memory;
export const saved = () => data.saved;
export const usage = () => data.usage;
export const exportAll = () => JSON.stringify({ app: 'outerspace-web', version: 2, exportedAt: new Date().toISOString(), ...data, settings: { ...data.settings, apiKey: '', keys: {}, token: '', accessCode: '' } }, null, 2);
export function importAll(text) {
  const d = JSON.parse(text);
  if (d.app !== 'outerspace-web' && d.app !== 'atlas-web') throw new Error('This is not an Outerspace export file.');
  const keep = { apiKey: data.settings.apiKey, token: data.settings.token, accessCode: data.settings.accessCode };
  data = { ...data, chats: d.chats || [], memory: d.memory || [], saved: d.saved || [], usage: d.usage || {}, settings: clean({ ...DEFAULTS, ...(d.settings || {}), ...keep }) };
  save();
}
export function wipe() { data = freshData(); save(); }

// ---- chats ----
export function newChat() { const c = { id: uid(), title: 'New chat', pinned: false, archived: false, updated: Date.now(), messages: [] }; data.chats.unshift(c); data.current = c.id; save(); return c; }
export const getChat = (id) => data.chats.find((c) => c.id === id);
export const current = () => getChat(data.current);
export const setCurrent = (id) => { data.current = id; save(); };
export function addMsg(chat, m) {
  const target = (chat && chat.id && getChat(chat.id)) || chat;
  const msg = { id: uid(), ts: Date.now(), ...m };
  target.messages.push(msg); target.updated = Date.now();
  if (target.title === 'New chat' && m.role === 'user') target.title = m.text.replace(/\s+/g, ' ').slice(0, 48) || 'New chat';
  save(); return msg;
}
export function deleteChat(id) { data.deleted[id] = Date.now(); data.chats = data.chats.filter((c) => c.id !== id); if (data.current === id) data.current = null; save(); }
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
  const note = '\n\nYou run inside the Outerspace web app. It can turn any of your answers into downloadable PDFs, Word documents (.docx/.doc), PowerPoint decks (.pptx), and live-preview HTML websites. If the user asks for a PDF, Word doc, PowerPoint, or HTML website, write complete, richly structured content (start documents with a # title, separate slides with ---, and write full self-contained HTML5 for websites) and never say you cannot create them.';
  return (mem ? base + '\n\nThings to remember about the user:\n' + mem : base) + note;
}
export const phoneReady = () => !!(data.settings.endpoint && data.settings.token);
