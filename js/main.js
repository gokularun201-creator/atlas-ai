import * as st from './store.js';
import { el, $ } from './util.js';
import { renderDrawer, renderChat, runTask } from './chat.js';
import { renderPage, applyTheme } from './pages.js';
import { dayKey } from './util.js';
import { toast } from './ui.js';
import * as auth from './auth.js';

st.load(auth.user()?.id || null); applyTheme();
const app = $('#app');
const drawer = el('aside', { class: 'drawer', 'aria-label': 'Chats' });
const scrim = el('div', { class: 'scrim', hidden: true });
const main = el('main', { class: 'main' });
app.replaceChildren(drawer, scrim, main);
const closeDrawer = () => { drawer.classList.remove('open'); scrim.hidden = true; };
const openDrawer = () => { drawer.classList.add('open'); scrim.hidden = false; };
scrim.addEventListener('click', closeDrawer);
const paintDrawer = renderDrawer(drawer, closeDrawer);
st.subscribe(paintDrawer);

let pageEl = null;
let lastRoute = '';
const navStack = [];
export function goBack(fallback = '#/chat') {
  if (navStack.length > 1) {
    navStack.pop();
    location.hash = '#/' + navStack[navStack.length - 1];
    return;
  }
  location.hash = fallback;
}
function route() {
  const h = (location.hash.replace(/^#\/?/, '') || 'chat').replace(/\/$/, '');
  // Signed-out visitors only get the welcome page, which holds the sign-in button.
  if (auth.configured() && !auth.user() && h !== 'welcome') { location.hash = '#/welcome'; return; }
  document.body.classList.toggle('is-welcome', h === 'welcome');
  const keep = (pageEl && h === lastRoute) ? pageEl.querySelector('.body')?.scrollTop : 0;
  lastRoute = h;
  if (pageEl) { pageEl.remove(); pageEl = null; }
  if (!st.S().onboarded && h === 'chat') { location.hash = '#/welcome'; return; }
  if (h === 'chat') {
    navStack.length = 0; navStack.push('chat');
    renderChat(main, openDrawer); return;
  }
  if (navStack[navStack.length - 1] !== h) {
    if (navStack.length >= 2 && navStack[navStack.length - 2] === h) navStack.pop();
    else navStack.push(h);
  }
  const p = renderPage(h, openDrawer);
  if (!p) { location.hash = '#/chat'; return; }
  pageEl = p; app.append(p); const b = p.querySelector('.body'); if (b) b.scrollTop = keep || 0;
}
window.addEventListener('hashchange', route);
document.addEventListener('atlas:refresh', route);
document.addEventListener('atlas:back', (e) => goBack(e.detail));
window.matchMedia('(min-width: 900px)').addEventListener('change', (e) => {
  if (e.matches) closeDrawer();
});
document.addEventListener('atlas:chat', () => { if ((location.hash.replace(/^#\/?/, '') || 'chat') === 'chat') renderChat(main, openDrawer); });
(async () => {
  try {
    const signedIn = await auth.handleCallback();
    if (signedIn && auth.user()) {
      st.setS({ onboarded: true });
      if (location.hash !== '#/chat') location.hash = '#/chat';
    }
  } catch (e) { toast('Google sign-in error: ' + e.message); }
  if (auth.user() && !st.S().onboarded) st.setS({ onboarded: true });
  route(); auth.start();
  let lastUid = auth.user()?.id || null;
  auth.onChange(() => {
    const curUid = auth.user()?.id || null;
    const h = (location.hash.replace(/^#\/?/, '') || 'chat').replace(/\/$/, '');
    if (curUid !== lastUid) {
      lastUid = curUid;
      applyTheme();
      route();
    } else if (h === 'account') {
      route();
    }
  });
})();

// Timed tasks: run while this tab is open and the phone is connected.
setInterval(() => {
  if (!st.phoneReady()) return;
  const now = new Date(); const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  for (const t of st.saved()) {
    if (!t.time || t.time !== hhmm || !(t.days || []).includes(now.getDay())) continue;
    const stamp = dayKey() + ' ' + hhmm; if (t.last === stamp) continue;
    t.last = stamp; st.save(); const c = st.newChat(); c.title = 'Scheduled: ' + t.title; st.save();
    runTask(c, t.goal); toast('Running scheduled task: ' + t.title);
    if ((location.hash.replace(/^#\/?/, '') || 'chat') === 'chat') renderChat(main, openDrawer);
  }
}, 20000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
