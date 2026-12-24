// Supabase Google sign-in (PKCE, no library) + cross-device sync of chats, memory, saved tasks and preferences.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import * as st from './store.js';

const SKEY = 'atlas.auth.v1', PKCE = 'atlas.pkce.v1';
export const configured = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;
let session = null; let status = 'idle'; let lastError = ''; let timer = null; let syncing = false;
const listeners = new Set();
export const onChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
const emit = () => listeners.forEach((f) => f());
export const syncStatus = () => ({ status, error: lastError });
try { session = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { session = null; }
export const user = () => (session && session.user) || null;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hdr = (token) => ({ apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) });
function setSession(j) {
  const u = j.user || {}; const m = u.user_metadata || {};
  session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
    user: { id: u.id, email: u.email, name: m.full_name || m.name || (u.email || '').split('@')[0] } };
  try { localStorage.setItem(SKEY, JSON.stringify(session)); } catch (e) { /* storage blocked */ }
}
export async function signInGoogle() {
  if (!configured()) throw new Error('Google login is not set up on this server yet.');
  const bytes = crypto.getRandomValues(new Uint8Array(48)); const verifier = b64url(bytes);
  try { localStorage.setItem(PKCE, verifier); } catch (e) { throw new Error('Browser storage is blocked, so sign-in cannot continue.'); }
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const redirect = encodeURIComponent(location.origin + '/');
  location.assign(`${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${redirect}&code_challenge=${challenge}&code_challenge_method=s256&prompt=select_account`);
}
/** Call once on page load. Returns true if a sign-in callback was handled. */
export async function handleCallback() {
  const p = new URLSearchParams(location.search);
  const hp = new URLSearchParams(location.hash.startsWith('#') && location.hash.includes('access_token=') ? location.hash.slice(1) : '');
  const err = p.get('error_description') || p.get('error') || hp.get('error_description') || hp.get('error');
  const code = p.get('code');
  const accessToken = hp.get('access_token');
  if (!code && !err && !accessToken) return false;
  history.replaceState(null, '', location.pathname + '#/chat');
  if (err) throw new Error(err);
  if (accessToken) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: hdr(accessToken) });
    const u = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(u.error_description || u.msg || 'Sign-in failed.');
    setSession({ access_token: accessToken, refresh_token: hp.get('refresh_token') || '', expires_in: Number(hp.get('expires_in') || 3600), user: u });
    st.switchAccount(session?.user?.id || null); emit(); return true;
  }
  const verifier = localStorage.getItem(PKCE); localStorage.removeItem(PKCE);
  if (!verifier) throw new Error('Sign-in expired (missing PKCE verifier). Please click Continue with Google again.');
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`, { method: 'POST', headers: hdr(), body: JSON.stringify({ auth_code: code, code_verifier: verifier }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || 'Sign-in failed.');
  setSession(j); st.switchAccount(session?.user?.id || null); emit(); return true;
}
export async function freshToken() {
  if (!session) return '';
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: hdr(), body: JSON.stringify({ refresh_token: session.refresh_token }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { session = null; try { localStorage.removeItem(SKEY); } catch (e) { /* ignore */ } st.switchAccount(null); emit(); return ''; }
  setSession(j); return session.access_token;
}
export async function signOut() {
  clearTimeout(timer);
  const t = session && session.access_token; session = null; status = 'idle'; lastError = '';
  try { localStorage.removeItem(SKEY); } catch (e) { /* ignore */ }
  st.switchAccount(null);
  st.wipe();
  if (t && configured()) fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: 'POST', headers: hdr(t) }).catch(() => {});
  emit();
}

// ---------------- sync ----------------
async function rest(method, path, body, extra) {
  const t = await freshToken(); if (!t) throw new Error('Signed out.');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers: { ...hdr(t), ...(extra || {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.message || `Sync failed (${r.status})`); }
  return method === 'GET' ? r.json() : null;
}
function merge(a, b) {
  if (!b) return a;
  const deleted = { ...(b.deleted || {}) }; for (const [k, v] of Object.entries(a.deleted || {})) deleted[k] = Math.max(deleted[k] || 0, v);
  const byId = (xs, ys, stamp) => { const m = new Map(); for (const x of [...(ys || []), ...(xs || [])]) { const o = m.get(x.id); if (!o || (stamp(x) > stamp(o))) m.set(x.id, x); } return [...m.values()]; };
  const alive = (x, stamp) => !(deleted[x.id] && deleted[x.id] >= stamp(x));
  const cStamp = (c) => c.updated || 0; const zero = () => 0;
  const chats = byId(a.chats, b.chats, cStamp).filter((c) => alive(c, cStamp)).sort((x, y) => y.updated - x.updated);
  const memory = byId(a.memory, b.memory, zero).filter((x) => !deleted[x.id]);
  const saved = byId(a.saved, b.saved, zero).filter((x) => !deleted[x.id]);
  const usage = { ...(b.usage || {}) }; for (const [k, v] of Object.entries(a.usage || {})) usage[k] = (usage[k] && usage[k].req > v.req) ? usage[k] : v;
  const newer = (b.modified || 0) > (a.modified || 0);
  return { chats, memory, saved, usage, deleted, prefs: newer ? { ...a.prefs, ...b.prefs } : a.prefs, modified: Math.max(a.modified || 0, b.modified || 0) };
}
export async function syncNow() {
  if (!configured() || !user() || syncing) return;
  syncing = true; status = 'syncing'; lastError = ''; emit();
  try {
    const rows = await rest('GET', 'user_data?select=data,updated_at&limit=1');
    const remote = rows[0] && rows[0].data;
    const merged = merge(st.snapshot(), remote);
    st.applySnapshot(merged);
    const body = JSON.stringify(merged);
    if (body.length > 900000) throw new Error('Too much data to sync. Delete old chats or archive them.');
    await rest('POST', 'user_data?on_conflict=user_id', { user_id: user().id, data: merged, updated_at: new Date().toISOString() }, { Prefer: 'resolution=merge-duplicates,return=minimal' });
    st.markSynced(); status = 'synced';
  } catch (e) { status = 'error'; lastError = e.message; }
  syncing = false; emit();
}
export function start() {
  if (!configured() || !user()) return;
  syncNow();
  st.subscribe(() => { if (!user() || syncing || !st.dirty()) return; clearTimeout(timer); timer = setTimeout(syncNow, 3000); });
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
}
