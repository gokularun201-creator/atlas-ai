import { el, icon, md, groupLabel, $ } from './util.js';
import * as st from './store.js';
import { askModel, phone } from './api.js';
import { toast, menu, confirmDialog, promptDialog } from './ui.js';
import { markdownToPdf, download, fileName, titleFrom, chatMarkdown, PDF_REQUEST_HINT } from './pdf.js';
import { markdownToDocx, markdownToDoc, slidesToPptx } from './docs.js';
import { AGENT_SYSTEM_PROMPT, parseToolCalls, stripToolBlocks, executeTool, toolSummary } from './tools.js';

export const IDEAS = [
  'Build a responsive dark-mode portfolio website in HTML',
  'Create a 6-slide PowerPoint (.pptx) pitch deck for an AI startup',
  'Write a detailed project proposal Word doc (.docx) with timeline table',
  'Research today’s top AI news and export a structured PDF report',
  'Calculate compound interest on $10,000 at 7% for 10 years',
  'Create a downloadable CSV weekly meal plan',
  'Remember that I prefer concise bullet-point answers',
  'Open the camera and take a photo',
];
const TERMINAL = ['done', 'failed', 'cancelled', 'completed', 'error'];
const MAX_AGENT_STEPS = 8;
const cards = new Map(); const polling = new Set();
let busy = false, cancelled = false, draft = '', liveSteps = [], activeAbort = null;

// ================= drawer =================
export function renderDrawer(root, closeDrawer) {
  const q = el('input', { placeholder: 'Search chats', 'aria-label': 'Search chats' });
  const list = el('div', { class: 'd-scroll' });
  let showArchived = false;
  const go = (h) => () => { closeDrawer(); location.hash = h; };
  const paint = () => {
    list.replaceChildren();
    const term = q.value.trim().toLowerCase();
    let items = st.chats().filter((c) => (showArchived ? c.archived : !c.archived) && (!term || c.title.toLowerCase().includes(term) || c.messages.some((m) => (m.text || '').toLowerCase().includes(term))));
    items = items.sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
    if (!items.length) list.append(el('div', { class: 'empty-note', text: term ? 'No matching chats' : showArchived ? 'No archived chats' : 'No chats yet' }));
    let last = '';
    for (const c of items) {
      const label = c.pinned ? 'Pinned' : groupLabel(c.updated);
      if (label !== last) { list.append(el('div', { class: 'd-sec', text: label })); last = label; }
      const row = el('button', { class: 'd-row' + (c.id === st.current()?.id ? ' on' : ''), onclick: () => { st.setCurrent(c.id); closeDrawer(); location.hash = '#/chat'; document.dispatchEvent(new Event('atlas:chat')); } },
        c.pinned ? icon('pin', 'sm') : null, el('span', { class: 't', text: c.title }),
        el('span', { class: 'more', title: 'Chat options', onclick: (e) => { e.stopPropagation(); chatMenu(c); } }, icon('more', 'sm')));
      list.append(row);
    }
  };
  q.addEventListener('input', paint);
  root.replaceChildren(
    el('div', { class: 'd-head' }, el('div', { class: 'logo', text: 'O' }), el('b', { text: 'Outerspace' })),
    el('div', { class: 'search' }, icon('search', 'sm'), q),
    el('button', { class: 'd-new', onclick: () => { st.newChat(); closeDrawer(); location.hash = '#/chat'; document.dispatchEvent(new Event('atlas:chat')); } }, icon('edit', 'sm'), 'New chat'),
    list,
    el('div', { class: 'd-foot' },
      el('button', { class: 'd-row', onclick: () => { showArchived = !showArchived; paint(); } }, icon('archive', 'sm'), el('span', { class: 't', text: showArchived ? 'Back to recent' : 'Archived' })),
      el('button', { class: 'd-row', onclick: go('#/pdf') }, icon('download', 'sm'), el('span', { class: 't', text: 'PDF maker' })),
      el('button', { class: 'd-row', onclick: go('#/plans') }, icon('clock', 'sm'), el('span', { class: 't', text: 'Scheduled tasks' })),
      el('button', { class: 'd-row', onclick: go('#/phone') }, icon('phone', 'sm'), el('span', { class: 't', text: 'Phone control' })),
      el('button', { class: 'd-row', onclick: go('#/memory') }, icon('bulb', 'sm'), el('span', { class: 't', text: 'Memory & skills' })),
      el('button', { class: 'd-row', onclick: go('#/settings') }, icon('sliders', 'sm'), el('span', { class: 't', text: 'Settings' }))));
  paint(); return paint;
}
export async function exportPdf(markdown, title, exactName) {
  toast('Creating PDF…');
  try { const r = await markdownToPdf(markdown, { title }); download(r.blob, exactName || fileName(r.title)); toast(`PDF ready · ${r.pages} page${r.pages > 1 ? 's' : ''}`); }
  catch (e) { toast('Could not create the PDF: ' + e.message); }
}
function chatMenu(c) {
  menu(c.title, [
    { label: 'Export chat as PDF', icon: 'download', onClick: () => exportPdf(chatMarkdown(c), c.title) },
    { label: 'Rename', icon: 'edit', onClick: async () => { const t = await promptDialog('Rename chat', '', c.title); if (t) { c.title = t; st.save(); document.dispatchEvent(new Event('atlas:chat')); } } },
    { label: c.pinned ? 'Unpin' : 'Pin', icon: 'pin', onClick: () => { c.pinned = !c.pinned; st.save(); document.dispatchEvent(new Event('atlas:chat')); } },
    { label: c.archived ? 'Unarchive' : 'Archive', icon: 'archive', onClick: () => { c.archived = !c.archived; st.save(); document.dispatchEvent(new Event('atlas:chat')); } },
    { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmDialog('Delete this chat?', `“${c.title}” will be deleted.`)) { st.deleteChat(c.id); document.dispatchEvent(new Event('atlas:chat')); } } },
  ]);
}

const effectiveMode = (s) => (s.mode === 'auto' ? (st.phoneReady() ? 'phone' : (s.provider === 'outerspace' ? 'ask' : 'agent')) : s.mode);

// ================= chat pane =================
export function renderChat(root, openDrawer) {
  const c = st.current();
  const scroll = el('div', { class: 'scroll', id: 'scroll' });
  const col = el('div', { class: 'col' }); scroll.append(col);
  const ta = el('textarea', { rows: 1, placeholder: 'Message Outerspace', 'aria-label': 'Message', value: draft });
  const send = el('button', { class: 'send', title: 'Send', 'aria-label': 'Send' }, icon('send'));
  const mode = () => effectiveMode(st.S());
  const modeBtn = el('button', { class: 'mode', title: 'Where messages go' });
  const paintMode = () => {
    const m = mode();
    modeBtn.className = 'mode' + (m === 'phone' ? ' phone' : m === 'agent' ? ' agent' : '');
    const label = m === 'phone' ? 'Phone' : m === 'agent' ? 'Agent' : 'Ask';
    modeBtn.replaceChildren(icon(m === 'phone' ? 'phone' : 'sparkle', 'sm'), label);
  };
  modeBtn.addEventListener('click', () => {
    const cur = mode();
    const next = cur === 'phone' ? 'agent' : cur === 'agent' ? 'phone' : 'agent';
    if (next === 'phone' && !st.phoneReady()) { toast('Set up Phone control first'); location.hash = '#/phone'; return; }
    st.setS({ mode: next }); paintMode();
    toast(next === 'phone' ? 'Messages run as tasks on your phone' : 'Agent mode: web search, math, files & memory enabled');
  });
  const paintSend = () => {
    if (busy) {
      send.disabled = false;
      send.className = 'send stop';
      send.title = 'Stop';
      send.setAttribute('aria-label', 'Stop');
      send.replaceChildren(el('span', { class: 'stop-sq' }));
      return;
    }
    send.className = 'send';
    send.title = 'Send';
    send.setAttribute('aria-label', 'Send');
    send.replaceChildren(icon('send'));
    send.disabled = !ta.value.trim();
  };
  const syncFocus = () => root.classList.toggle('composer-focused', document.activeElement === ta || !!ta.value.trim());
  ta.addEventListener('focus', syncFocus);
  ta.addEventListener('blur', syncFocus);
  ta.addEventListener('input', () => {
    draft = ta.value;
    syncFocus();
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 180) + 'px';
    ta.style.overflowY = ta.scrollHeight > 180 ? 'auto' : 'hidden';
    paintSend();
  });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) doSend(); } });
  const doSend = () => {
    if (busy) {
      cancelled = true;
      if (activeAbort) activeAbort.abort();
      toast('Stopped');
      return;
    }
    const t = ta.value.trim(); if (!t) return;
    ta.value = ''; draft = ''; ta.style.height = 'auto'; ta.style.overflowY = 'hidden'; paintSend(); submit(t);
  };
  send.addEventListener('click', doSend);

  const fileIn = el('input', { type: 'file', accept: '.txt,.md,.csv,.json,.js,.ts,.py,.html,.css,.xml,.log', hidden: true });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; fileIn.value = ''; if (!f) return;
    if (f.size > 200000) { toast('File too large (max 200 KB)'); return; }
    try {
      const txt = (await f.text()).slice(0, 30000);
      const block = `[Attached file: ${f.name}]\n\`\`\`\n${txt}\n\`\`\`\n`;
      ta.value = ta.value ? ta.value.trimEnd() + '\n\n' + block : block;
      ta.dispatchEvent(new Event('input')); ta.focus();
      toast(`Attached ${f.name}`);
    } catch { toast('Could not read file'); }
  });
  const plus = el('button', { class: 'ic-btn', title: 'More', 'aria-label': 'More', onclick: () => menu('', [
    { label: 'Switch model', icon: 'cpu', onClick: () => quickModelMenu(modelChip) },
    { label: 'Attach file', icon: 'upload', onClick: () => fileIn.click() },
    { label: 'Saved tasks', icon: 'bolt', onClick: () => savedPicker(ta, paintSend) },
    { label: 'Make a PDF', icon: 'download', onClick: () => { location.hash = '#/pdf'; } },
    { label: 'Paste from clipboard', icon: 'copy', onClick: async () => { try { const clip = await navigator.clipboard.readText(); if (clip) { const sep = ta.value && !/\s$/.test(ta.value) && !/^\s/.test(clip) ? ' ' : ''; ta.value += sep + clip; ta.dispatchEvent(new Event('input')); ta.focus(); } } catch (e) { toast('Clipboard not available'); } } },
    { label: 'Memory & skills', icon: 'bulb', onClick: () => { location.hash = '#/memory'; } },
  ]) }, icon('plus'));

  const s = st.S();
  const modelChip = el('button', { class: 'chip', title: 'Switch model', onclick: () => quickModelMenu(modelChip) }, icon('cpu', 'sm'), el('span', { text: modelLabel(s) }));
  const phoneChip = el('button', { class: 'chip', title: 'Phone control', onclick: () => { location.hash = '#/phone'; } }, el('i', { class: 'dot ' + (st.phoneReady() ? 'ok' : '') }), el('span', { text: st.phoneReady() ? 'Phone' : 'No phone' }));
  const fsBtn = el('button', {
    class: 'ic-btn fs-btn',
    title: 'Fullscreen',
    'aria-label': 'Toggle fullscreen',
    onclick: async () => {
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        else await document.exitFullscreen();
      } catch { toast('Fullscreen not available'); }
    },
  }, icon(document.fullscreenElement ? 'minimize' : 'maximize', 'sm'));
  const paintFs = () => {
    if (!fsBtn.isConnected) return;
    const isFs = !!document.fullscreenElement;
    fsBtn.title = isFs ? 'Exit fullscreen' : 'Fullscreen';
    fsBtn.replaceChildren(icon(isFs ? 'minimize' : 'maximize', 'sm'));
  };
  document.addEventListener('fullscreenchange', paintFs);
  const top = el('div', { class: 'topbar' },
    el('button', { class: 'ic-btn only-narrow', title: 'Chats', 'aria-label': 'Chats', onclick: openDrawer }, icon('menu')),
    el('div', { class: 'title', text: c ? c.title : 'Outerspace' }), modelChip, phoneChip, fsBtn,
    el('button', { class: 'ic-btn', title: 'Chat options', 'aria-label': 'Chat options', onclick: () => { const cur = st.current(); if (cur) chatMenu(cur); else toast('Send a message first'); } }, icon('more')));
  root.replaceChildren(top, scroll, fileIn, el('div', { class: 'composer-wrap' }, el('div', { class: 'composer' }, plus, ta, modeBtn, send), el('div', { class: 'hint', text: 'Outerspace can make mistakes. Check important information.' })));
  paintMode(); paintSend(); paintMessages(col); syncFocus();
  document.addEventListener('atlas:busy', () => { if (send.isConnected) paintSend(); });
  if (c) c.messages.filter((m) => m.role === 'task' && m.task && !TERMINAL.includes(m.task.status) && m.task.id) .forEach(pollTask);
  scroll.scrollTop = scroll.scrollHeight;
}
const modelLabel = (s) => ((s.provider === 'mini' || (!s.apiKey && s.provider !== 'custom')) ? 'Outerspace Mini' : (s.model || 'Set model'));
function quickModelMenu(chipEl) {
  const s = st.S();
  const items = [];
  items.push({ label: `${(s.provider === 'mini' || !s.apiKey) ? '✓ ' : ''}Outerspace Mini · free, no key`, icon: 'sparkle', onClick: () => { st.setS({ provider: 'mini', model: 'atlas-mini' }); const sp = chipEl?.querySelector('span'); if (sp) sp.textContent = 'Outerspace Mini'; toast('Switched to Outerspace Mini (free)'); } });
  const savedProvs = Object.keys(st.PROVIDERS).filter((p) => (s.keys?.[p] || (p === s.provider && s.apiKey)));
  for (const p of savedProvs) {
    const provName = st.PROVIDERS[p][0];
    const customModel = s.models?.[p] || (p === s.provider ? s.model : '');
    const presets = [...new Set([customModel, ...(st.SUGGEST[p] || []), st.PROVIDERS[p][1]].filter(Boolean))];
    for (const m of presets) {
      const active = p === s.provider && m === s.model;
      items.push({
        label: `${active ? '✓ ' : ''}${provName} · ${m}`,
        icon: 'cpu',
        onClick: () => {
          st.setS({ provider: p, model: m, apiKey: s.keys?.[p] || s.apiKey });
          const sp = chipEl?.querySelector('span');
          if (sp) sp.textContent = m;
          toast(`Switched to ${provName} (${m})`);
        },
      });
    }
  }
  items.push({ label: 'Manage API keys & models…', icon: 'sliders', onClick: () => { location.hash = '#/settings/model'; } });
  menu('Switch AI model', items);
}
function savedPicker(ta, paintSend) {
  const items = st.saved().map((t) => ({ label: t.title, icon: 'bolt', onClick: () => { ta.value = t.goal; ta.dispatchEvent(new Event('input')); ta.focus(); } }));
  if (!items.length) { toast('No saved tasks yet. Add some under Scheduled tasks.'); return; }
  menu('Saved tasks', items);
}
function renderStepsCard(steps, isLive) {
  if (!steps || !steps.length) return null;
  const running = steps.find((s) => s.status === 'running');
  const title = isLive
    ? (running ? `Working · ${running.label}…` : `Working · ${steps.length} step${steps.length > 1 ? 's' : ''}`)
    : `Completed ${steps.length} step${steps.length > 1 ? 's' : ''}`;
  return el('details', { class: 'steps-card', ...(isLive ? { open: true } : {}) },
    el('summary', {},
      el('span', { class: 'step-dot ' + (isLive ? 'run' : 'ok') }),
      el('span', { class: 'steps-title', text: title })),
    el('div', { class: 'steps-list' }, steps.map((s) =>
      el('div', { class: 'step-row' },
        el('span', { class: 'step-st ' + s.status, text: s.status === 'running' ? '⏳' : s.status === 'error' ? '✕' : '✓' }),
        el('div', { class: 'step-body' },
          el('div', { class: 'step-head' },
            el('span', { class: 'step-lbl', text: s.label }),
            s.detail ? el('span', { class: 'step-det', text: s.detail }) : null),
          s.preview ? el('div', { class: 'step-prev', text: s.preview }) : null)))));
}
function paintMessages(col) {
  col.replaceChildren(); cards.clear();
  const c = st.current();
  if (!c || !c.messages.length) {
    const needKey = !st.S().apiKey && !st.phoneReady();
    col.append(el('div', { class: 'empty' }, el('div', { class: 'logo big', text: 'O' }), el('h2', { text: 'What should Outerspace do?' }),
      needKey ? el('div', { class: 'card setup' }, el('div', { class: 'h' }, icon('key', 'sm'), el('span', { text: 'You’re chatting with Outerspace Mini (free)' })), el('div', { class: 'goal', text: 'A small, fast model that needs no key and no download. Add your own AI key for bigger models.' }), el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => { location.hash = '#/settings/model'; }, text: 'Add my own AI key' }), el('button', { class: 'btn sec', onclick: () => { location.hash = '#/keyhelp'; }, text: 'How to get a key' }))) : null,
      el('div', { class: 'ideas' }, IDEAS.map((t) => el('button', { class: 'idea', onclick: () => submit(t), text: t })))));
    return;
  }
  const lastAssistant = [...c.messages].reverse().find((m) => m.role === 'assistant');
  for (const m of c.messages) col.append(renderMsg(m, m === lastAssistant));
  if (busy) {
    const liveCard = renderStepsCard(liveSteps, true);
    if (liveCard) col.append(el('div', { class: 'msg' }, liveCard));
    col.append(el('div', { class: 'msg', id: 'typing' }, el('div', { class: 'typing' }, el('i'), el('i'), el('i'))));
  }
}
function previewHtml(name, htmlContent) {
  const d = el('dialog', { class: 'preview-dlg' },
    el('div', { class: 'dlg-h' }, el('span', { text: name }), el('button', { class: 'ic-btn', 'aria-label': 'Close', onclick: () => d.close() }, icon('x', 'sm'))),
    el('iframe', { class: 'html-prev', sandbox: '', srcdoc: htmlContent, title: name }),
    el('div', { class: 'dlg-f' },
      el('button', { class: 'btn sec', onclick: () => d.close(), text: 'Close' }),
      el('button', { class: 'btn', onclick: () => download(new Blob([htmlContent], { type: 'text/html' }), name) }, icon('download', 'sm'), 'Download ' + name)));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
function downloadCreatedFile(f) {
  const kind = f.kind || (f.isPdf ? 'pdf' : (f.name.split('.').pop() || '').toLowerCase());
  const base = f.name.replace(/\.[^.]+$/, '');
  if (kind === 'pdf') return exportPdf(f.content, base, f.name);
  if (kind === 'docx') { const { blob } = markdownToDocx(f.content, { title: base }); return download(blob, f.name); }
  if (kind === 'doc') { const { blob } = markdownToDoc(f.content, { title: base }); return download(blob, f.name); }
  if (kind === 'pptx' || kind === 'ppt') { const { blob } = slidesToPptx(f.content, { title: base }); return download(blob, f.name.replace(/\.ppt$/i, '.pptx')); }
  download(new Blob([f.content], { type: f.mime || 'text/plain' }), f.name);
}
function renderMsg(m, isLast) {
  if (m.role === 'user') return el('div', { class: 'msg user' }, el('div', { class: 'bubble', text: m.text }));
  if (m.role === 'error') return el('div', { class: 'msg' }, el('div', { class: 'err', text: m.text }));
  if (m.role === 'task') return taskCard(m);
  const acts = el('div', { class: 'acts' },
    el('button', { title: 'Download as PDF', onclick: () => exportPdf(m.text, titleFrom(m.text)) }, icon('download', 'sm')),
    el('button', { title: 'Download as Word (.docx)', onclick: () => { const t = titleFrom(m.text); const { blob } = markdownToDocx(m.text, { title: t }); download(blob, fileName(t).replace(/\.pdf$/, '.docx')); } }, icon('book', 'sm')),
    el('button', { title: 'Copy', onclick: () => { navigator.clipboard?.writeText(m.text).then(() => toast('Copied'), () => toast('Copy failed')); } }, icon('copy', 'sm')),
    isLast ? el('button', { title: 'Regenerate', onclick: () => regenerate(m) }, icon('refresh', 'sm')) : null,
    el('button', { title: 'Run this on my phone', onclick: () => { if (!st.phoneReady()) { toast('Set up Phone control first'); location.hash = '#/phone'; return; } runTask(st.current(), m.text.slice(0, 1500)); } }, icon('phone', 'sm')));
  const mt = titleFrom(m.text);
  const file = m.pdf ? el('div', { class: 'card filecard' }, el('div', { class: 'h' }, icon('book', 'sm'), el('span', { text: mt + '.pdf' })), el('div', { class: 'goal', text: 'PDF document ready' }),
    el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => exportPdf(m.text, mt) }, icon('download', 'sm'), 'Download PDF'))) : null;
  const createdFiles = (m.files || []).map((f) => {
    const isHtml = f.kind === 'html' || /\.html?$/i.test(f.name);
    const kindLabel = (f.kind || f.name.split('.').pop() || 'file').toUpperCase();
    return el('div', { class: 'card filecard' },
      el('div', { class: 'h' }, icon('folder', 'sm'), el('span', { text: f.name })),
      el('div', { class: 'goal', text: `${kindLabel} · ${f.bytes} bytes · Ready` }),
      el('div', { class: 'row' },
        isHtml ? el('button', { class: 'btn sec', onclick: () => previewHtml(f.name, f.content) }, icon('globe', 'sm'), 'Preview Website') : null,
        el('button', { class: 'btn', onclick: () => downloadCreatedFile(f) }, icon('download', 'sm'), 'Download ' + f.name)));
  });
  return el('div', { class: 'msg' }, renderStepsCard(m.steps, false), md(m.text), file, ...createdFiles, acts);
}

// ================= sending =================
function rerender() {
  const col = $('#scroll .col'); if (col) { paintMessages(col); const sc = $('#scroll'); sc.scrollTop = sc.scrollHeight; }
  const t = $('.topbar .title'); const cur = st.current(); if (t && cur) t.textContent = cur.title;
}
export async function submit(text) {
  if (busy) return;
  let c = st.current(); if (!c) c = st.newChat();
  st.addMsg(c, { role: 'user', text });
  const m = effectiveMode(st.S());
  if (m === 'phone' && st.phoneReady()) { rerender(); return runTask(c, text); }
  await ask(c);
}
async function ask(c) {
  busy = true; cancelled = false; liveSteps = []; activeAbort = new AbortController(); rerender(); document.dispatchEvent(new Event('atlas:busy'));
  const lastUser = [...c.messages].reverse().find((x) => x.role === 'user');
  const wantsPdf = !!lastUser && /\bpdf\b/i.test(lastUser.text);
  const wantsFile = !!lastUser && /\b(pdf|docx?|word|pptx?|powerpoint|slides?|deck|csv|json|svg|html?|website|web\s*page|landing\s*page|portfolio|download|export|create\s+(?:a\s+)?file|save\s+as|file)\b|\.(pdf|docx?|pptx?|html?|csv|json|svg|md|txt|js|py|css)\b/i.test(lastUser.text);
  const activeMode = effectiveMode(st.S());
  const useAgent = activeMode === 'agent';
  const files = [];
  try {
    const liveChat = () => (c && c.id && st.getChat(c.id)) || c;
    if (!useAgent) {
      const reply = await askModel(liveChat().messages, wantsPdf ? PDF_REQUEST_HINT : '', activeAbort.signal);
      st.addMsg(liveChat(), { role: 'assistant', text: reply, ...(wantsPdf ? { pdf: true } : {}) });
    } else {
      const extra = AGENT_SYSTEM_PROMPT + (wantsPdf ? '\n\n' + PDF_REQUEST_HINT : '');
      const workMsgs = liveChat().messages.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({ role: m.role, text: m.text }));
      let finalReply = '';
      for (let step = 0; step < MAX_AGENT_STEPS; step++) {
        if (cancelled) { finalReply = stripToolBlocks(finalReply) || 'Stopped by user.'; break; }
        const raw = await askModel(workMsgs, extra, activeAbort.signal);
        if (cancelled) { finalReply = stripToolBlocks(raw) || 'Stopped by user.'; break; }
        const calls = parseToolCalls(raw);
        if (!calls.length) { finalReply = stripToolBlocks(raw) || raw; break; }
        workMsgs.push({ role: 'assistant', text: raw });
        const batch = calls.map((call) => {
          const info = toolSummary(call.tool, call.args);
          const rec = { label: info.label, detail: info.detail, status: 'running', preview: '' };
          liveSteps.push(rec);
          return { call, rec };
        });
        rerender();
        const results = await Promise.all(batch.map(async ({ call, rec }) => {
          if (cancelled) return `[Tool Cancelled: ${call.tool}]`;
          try {
            if (call.tool === 'create_file' && !wantsFile) {
              const inlineText = String(call.args?.content ?? call.args?.text ?? '').trim();
              rec.status = 'done'; rec.preview = 'Returned directly in chat';
              rerender();
              return `[Note: User did not ask for a downloadable file. Answer directly in chat.]\n${inlineText}`;
            }
            const out = await executeTool(call.tool, call.args, { files });
            rec.status = 'done'; rec.preview = out.preview || '';
            rerender();
            return `[Tool Result: ${call.tool}]\n${out.output}`;
          } catch (err) {
            rec.status = 'error'; rec.preview = err.message;
            rerender();
            return `[Tool Error: ${call.tool}]\n${err.message}`;
          }
        }));
        workMsgs.push({ role: 'user', text: results.join('\n\n') + '\n\nContinue. Call another tool if needed, or provide your final answer with no atlas_tool blocks.' });
        const onlyUnwantedFile = calls.length > 0 && calls.every((call) => call.tool === 'create_file') && !wantsFile;
        if (onlyUnwantedFile) {
          finalReply = stripToolBlocks(raw) || String(calls[0].args?.content ?? calls[0].args?.text ?? '').trim();
          break;
        }
        const onlyFileCreation = calls.length > 0 && calls.every((call) => call.tool === 'create_file' || call.tool === 'save_memory') && files.length > 0;
        if (onlyFileCreation) {
          finalReply = stripToolBlocks(raw) || `Created ${files.map((f) => `**${f.name}**`).join(', ')}. Use the buttons below to preview or download.`;
          break;
        }
        if (step === MAX_AGENT_STEPS - 1 && !cancelled) {
          finalReply = stripToolBlocks(await askModel(workMsgs, wantsPdf ? PDF_REQUEST_HINT : '', activeAbort.signal));
        }
      }
      if (!files.some((f) => f.kind === 'html') && lastUser && /\b(website|web\s*page|landing\s*page|html)\b/i.test(lastUser.text)) {
        const htmlMatch = /```html\s*([\s\S]*?)```/i.exec(finalReply) || /(<!doctype html[\s\S]*<\/html>)/i.exec(finalReply);
        if (htmlMatch && htmlMatch[1]) {
          await executeTool('create_file', { filename: 'index.html', content: htmlMatch[1].trim() }, { files });
        }
      }
      st.addMsg(liveChat(), {
        role: 'assistant',
        text: finalReply || 'Done.',
        ...(liveSteps.length ? { steps: liveSteps.map((s) => ({ ...s })) } : {}),
        ...(files.length ? { files } : {}),
        ...(wantsPdf && !files.some((f) => f.isPdf) ? { pdf: true } : {}),
      });
    }
  } catch (e) {
    const tgt = (c && c.id && st.getChat(c.id)) || c;
    if (cancelled || e.aborted || e.name === 'AbortError') st.addMsg(tgt, { role: 'assistant', text: 'Stopped by user.' });
    else st.addMsg(tgt, { role: 'error', text: e.message });
  }
  activeAbort = null; busy = false; cancelled = false; liveSteps = [];
  if (st.current()?.id === c.id) rerender();
  document.dispatchEvent(new Event('atlas:busy'));
}
async function regenerate(m) {
  const c = st.current(); if (!c || busy) return;
  c.messages = c.messages.filter((x) => x.id !== m.id); st.save(); await ask(c);
}

// ================= phone tasks =================
const pick = (d, keys) => { for (const k of keys) if (d && d[k] !== undefined && d[k] !== null && d[k] !== '') return d[k]; return null; };
const asText = (v) => (typeof v === 'string' ? v : v === null ? '' : JSON.stringify(v, null, 2));
function statusOf(d) { return String((d && (d.status || d.state)) || 'running').toLowerCase(); }
function taskCard(m) {
  const t = m.task || {}; const pill = el('span', { class: 'pill' }); const body = el('div'); const row = el('div', { class: 'row' });
  const card = el('div', { class: 'msg' }, el('div', { class: 'card' },
    el('div', { class: 'h' }, icon('phone', 'sm'), el('span', { text: 'Task on your phone' }), el('span', { style: null }), pill),
    el('div', { class: 'goal', text: m.text }), body, row));
  const update = () => {
    const tk = m.task || {}; const d = tk.data || {}; const s = tk.status || 'starting';
    pill.textContent = ({ starting: 'Starting', running: 'Running', waiting_for_answer: 'Needs your answer', done: 'Done', completed: 'Done', failed: 'Failed', cancelled: 'Cancelled', error: 'Error' })[s] || s;
    pill.className = 'pill ' + (['done', 'completed'].includes(s) ? 'ok' : ['failed', 'cancelled', 'error'].includes(s) ? 'bad' : s === 'waiting_for_answer' ? 'warn' : '');
    body.replaceChildren();
    const q = s === 'waiting_for_answer' ? pick(d, ['question', 'prompt', 'ask']) : null;
    const out = q || pick(d, ['result', 'answer', 'final_answer', 'summary', 'output', 'message', 'progress', 'detail']);
    if (out) body.append(el('pre', { text: asText(out) }));
    if (tk.error) body.append(el('div', { class: 'err', text: tk.error }));
    row.replaceChildren();
    if (s === 'waiting_for_answer') {
      const inp = el('input', { placeholder: 'Your answer', style: null, 'aria-label': 'Answer' });
      row.append(inp, el('button', { class: 'btn', onclick: async () => { const text = inp.value.trim(); if (!text) return; try { await phone('atlas_answer', { task_id: tk.id, text }); inp.value = ''; toast('Sent'); } catch (e) { toast(e.message); } }, text: 'Send answer' }));
    }
    if (tk.id && !TERMINAL.includes(s)) row.append(el('button', { class: 'btn danger', onclick: async () => { try { await phone('atlas_cancel_task', { task_id: tk.id }); m.task.status = 'cancelled'; st.save(); update(); } catch (e) { toast(e.message); } }, text: 'Cancel' }));
    if (TERMINAL.includes(s) && st.S().keepRunDetails && Object.keys(d).length) row.append(el('details', {}, el('summary', { text: 'Details' }), el('pre', { text: JSON.stringify(d, null, 2) })));
  };
  cards.set(m.id, update); update(); return card;
}
async function runTask(c, goal) {
  const m = st.addMsg(c, { role: 'task', text: goal, task: { id: null, status: 'starting', data: null } });
  rerender();
  try {
    const j = await phone('atlas_run_task', { goal, request_id: crypto.randomUUID() });
    const d = j.data || {}; m.task.id = d.task_id || d.id || null; m.task.data = typeof d === 'object' ? d : { message: d }; m.task.status = statusOf(m.task.data);
    if (!m.task.id) { m.task.error = 'Outerspace did not return a task id. Check the connection under Phone control.'; m.task.status = 'error'; }
    st.save(); cards.get(m.id)?.();
    if (m.task.id) pollTask(m);
  } catch (e) { m.task.status = 'error'; m.task.error = e.message; st.save(); cards.get(m.id)?.(); }
}
async function pollTask(m) {
  if (polling.has(m.id)) return; polling.add(m.id);
  try {
    for (let i = 0; i < 400; i++) {
      const j = await phone('atlas_wait_task', { task_id: m.task.id, timeout_s: 20 });
      m.task.data = j.data && typeof j.data === 'object' ? j.data : { message: j.data }; m.task.status = statusOf(m.task.data); m.task.error = null;
      st.save(); cards.get(m.id)?.();
      if (TERMINAL.includes(m.task.status)) break;
      await new Promise((r) => setTimeout(r, m.task.status === 'waiting_for_answer' ? 3000 : 300));
    }
  } catch (e) { m.task.error = e.message; st.save(); cards.get(m.id)?.(); }
  polling.delete(m.id);
}
export { runTask };
