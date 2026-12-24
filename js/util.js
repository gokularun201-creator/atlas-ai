const NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  menu: 'M4 7h16M4 12h16M4 17h10', plus: 'M12 5v14M5 12h14', send: 'M12 19V5M5 12l7-7 7 7', more: 'M5 12h.01M12 12h.01M19 12h.01',
  chevR: 'M9 6l6 6-6 6', chevL: 'M15 6l-6 6 6 6', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M13 4v4M7 10v4M15 16v4', phone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  chart: 'M5 20V10M12 20V4M19 20v-7', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  pin: 'M12 17v5M8 3h8l-1 6 3 4H6l3-4-1-6z', archive: 'M3 5h18v4H3zM5 9v10h14V9M10 13h4', edit: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4',
  copy: 'M9 9h10v11H9zM5 15V4h10', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7', check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6L6 18',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', cpu: 'M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  key: 'M15 7a4 4 0 1 1-3.6 5.7L4 20v-3h3v-3h3l1.4-1.4', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', folder: 'M3 6h6l2 2h10v11H3z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', play: 'M7 4l13 8-13 8z', stop: 'M6 6h12v12H6z', book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  maximize: 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3',
  minimize: 'M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3',
  chat: 'M4 5h16v11H9l-5 4z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.4M12 16.5h.01', back: 'M19 12H5M11 6l-6 6 6 6',
};
export function icon(name, cls = '') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', PATHS[name] || PATHS.info); s.appendChild(p);
  return s;
}
export function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return n;
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 9));
export const $ = (s, r = document) => r.querySelector(s);
export function dayKey(ts = Date.now()) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function groupLabel(ts) {
  const t = dayKey(), y = dayKey(Date.now() - 864e5), k = dayKey(ts);
  return k === t ? 'Today' : k === y ? 'Yesterday' : (Date.now() - ts < 7 * 864e5 ? 'Previous 7 days' : 'Earlier');
}

// ---------- safe markdown -> DOM (no innerHTML) ----------
function inline(text) {
  const f = document.createDocumentFragment();
  const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) f.append(text.slice(last, m.index));
    const t = m[0];
    if (t[0] === '`') f.append(el('code', { text: t.slice(1, -1) }));
    else if (t.startsWith('**')) f.append(el('strong', { text: t.slice(2, -2) }));
    else if (t[0] === '*') f.append(el('em', { text: t.slice(1, -1) }));
    else { const mm = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/.exec(t); f.append(el('a', { href: mm[2], target: '_blank', rel: 'noopener noreferrer', text: mm[1] })); }
    last = m.index + t.length;
  }
  if (last < text.length) f.append(text.slice(last));
  return f;
}
export function md(src) {
  const root = el('div', { class: 'ans' });
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  let i = 0, para = [];
  const flush = () => { if (para.length) { const p = el('p'); para.forEach((l, j) => { if (j) p.append(el('br')); p.append(inline(l)); }); root.append(p); para = []; } };
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      flush(); const code = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      const rawCode = code.join('\n');
      const cp = el('button', { class: 'code-copy', type: 'button', text: 'Copy', onclick: () => { navigator.clipboard?.writeText(rawCode).then(() => { cp.textContent = 'Copied ✓'; setTimeout(() => { cp.textContent = 'Copy'; }, 1500); }, () => {}); } });
      root.append(el('div', { class: 'codewrap' }, cp, el('pre', {}, el('code', { text: rawCode }))));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      flush(); const cells = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(l); i += 2; const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
      root.append(el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, head.map((c) => el('th', {}, inline(c))))), el('tbody', {}, body.map((r) => el('tr', {}, r.map((c) => el('td', {}, inline(c)))))))));
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    if (h) { flush(); root.append(el('h' + h[1].length, {}, inline(h[2]))); i++; continue; }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      flush(); const ordered = /^\s*\d+\./.test(l); const list = el(ordered ? 'ol' : 'ul');
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { list.append(el('li', {}, inline(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')))); i++; }
      root.append(list); continue;
    }
    if (!l.trim()) { flush(); i++; continue; }
    para.push(l); i++;
  }
  flush();
  return root;
}

