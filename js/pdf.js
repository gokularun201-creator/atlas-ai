// PDF maker without libraries: lays Markdown out on canvas pages, embeds them as JPEG in a hand-built PDF,
// and adds an invisible text layer so Latin text stays searchable and copyable. Works for any script the device can draw.
const PW = 595.28, PH = 841.89, M = 54, SCALE = 2, INK = '#1b1b1f', MUTED = '#6a6a73', ACCENT = '#0a5fd8';
const FONT = '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Noto Sans", "Noto Sans Tamil", "Noto Sans Devanagari", "Noto Sans Bengali", Arial, sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';

// ---------- Markdown -> blocks ----------
export function inline(text) {
  const runs = []; const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g; let last = 0, m;
  const push = (t, o) => { if (t) runs.push({ t, ...o }); };
  while ((m = re.exec(text))) {
    push(text.slice(last, m.index), {}); const t = m[0];
    if (t[0] === '`') push(t.slice(1, -1), { c: true });
    else if (t.startsWith('**')) push(t.slice(2, -2), { b: true });
    else if (t[0] === '*') push(t.slice(1, -1), { i: true });
    else { const mm = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/.exec(t); push(mm[1], { link: true }); }
    last = m.index + t.length;
  }
  push(text.slice(last), {}); return runs;
}
const plain = (runs) => runs.map((r) => r.t).join('');
export function parseBlocks(src) {
  const lines = String(src || '').replace(/\r/g, '').split('\n'); const out = []; let i = 0, para = [];
  const flush = () => { if (para.length) { out.push({ k: 'p', runs: inline(para.join(' ')) }); para = []; } };
  const cells = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const isRow = (x) => /^\s*\|.*\|\s*$/.test(x); const isSep = (x) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(x);
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { flush(); const code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; out.push({ k: 'code', lines: code }); continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(l); if (h) { flush(); out.push({ k: 'h', n: h[1].length, runs: inline(h[2]) }); i++; continue; }
    if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { flush(); out.push({ k: 'hr' }); i++; continue; }
    if (isRow(l) && i + 1 < lines.length && isSep(lines[i + 1])) {
      flush(); const head = cells(l).map(inline); i += 2; const rows = [];
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]).map(inline)); out.push({ k: 'table', head, rows }); continue;
    }
    if (/^\s*>\s?/.test(l)) { flush(); const q = []; while (i < lines.length && /^\s*>\s?/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); out.push({ k: 'quote', runs: inline(q.join(' ')) }); continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      flush(); const items = []; let n = 0;
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        const mm = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(lines[i]); n += 1; items.push({ lvl: mm[1].length >= 2 ? 1 : 0, mark: /\d/.test(mm[2]) ? mm[2] : '•', runs: inline(mm[3]) }); i++;
      }
      out.push({ k: 'list', items }); continue;
    }
    if (!l.trim()) { flush(); i++; continue; }
    para.push(l.trim()); i++;
  }
  flush(); return out;
}

// ---------- layout ----------
class Layout {
  constructor() { this.pages = [[]]; this.y = M; this.ctx = document.createElement('canvas').getContext('2d'); }
  get ops() { return this.pages[this.pages.length - 1]; }
  font(size, o = {}) { return `${o.i ? 'italic ' : ''}${o.b ? 'bold ' : ''}${size}px ${o.c ? MONO : FONT}`; }
  width(text, f) { this.ctx.font = f; return this.ctx.measureText(text).width; }
  ensure(h) { if (this.y + h > PH - M - 8) { this.pages.push([]); this.y = M; } }
  space(h) { this.y += h; }
  // wrap styled runs into lines inside [x, x+w]
  flow(runs, { size = 11, x = M, w = PW - 2 * M, color = INK, bold = false, italic = false, lh = 1.5, after = 6 } = {}) {
    const toks = [];
    for (const r of runs) {
      const f = this.font(size - (r.c ? 1 : 0), { b: bold || r.b, i: italic || r.i, c: r.c });
      for (const part of r.t.split(/(\s+)/)) { if (!part) continue; toks.push({ s: part, f, col: r.link ? ACCENT : color, code: !!r.c, sp: /^\s+$/.test(part) }); }
    }
    let line = [], lw = 0; const lineH = size * lh;
    const emit = () => {
      while (line.length && line[line.length - 1].sp) { lw -= line[line.length - 1].w; line.pop(); }
      if (!line.length) return; this.ensure(lineH); let cx = x;
      for (const t of line) { if (t.code && !t.sp) this.ops.push({ k: 'r', x: cx - 1, y: this.y - 1, w: t.w + 2, h: lineH - 1, col: '#eef0f3' }); this.ops.push({ k: 't', x: cx, y: this.y + size * 1.02, s: t.s, f: t.f, col: t.col, sz: size, w: t.w }); cx += t.w; }
      this.y += lineH; line = []; lw = 0;
    };
    for (const tk of toks) {
      let pieces = [tk.s]; const mw = this.width(tk.s, tk.f);
      if (!tk.sp && mw > w) { pieces = []; let cur = ''; for (const ch of tk.s) { if (this.width(cur + ch, tk.f) > w && cur) { pieces.push(cur); cur = ch; } else cur += ch; } if (cur) pieces.push(cur); }
      for (const ps of pieces) {
        const pw = this.width(ps, tk.f); if (tk.sp && !line.length) continue;
        if (lw + pw > w && line.length) emit(); if (tk.sp && !line.length) continue;
        line.push({ ...tk, s: ps, w: pw }); lw += pw;
      }
    }
    emit(); this.y += after;
  }
  block(b, ctxInfo) {
    const full = PW - 2 * M;
    if (b.k === 'h') { const sz = [0, 20, 15.5, 13][b.n]; this.space(b.n === 1 ? 8 : 6); this.ensure(sz * 2.2); this.flow(b.runs, { size: sz, bold: true, lh: 1.3, after: b.n === 1 ? 4 : 3 }); if (b.n === 1) { this.ops.push({ k: 'l', x1: M, y1: this.y - 1, x2: PW - M, y2: this.y - 1, col: '#d8dae0' }); this.space(8); } }
    else if (b.k === 'p') this.flow(b.runs, { size: 11, after: 7 });
    else if (b.k === 'quote') { const y0 = this.y; this.flow(b.runs, { size: 11, x: M + 14, w: full - 14, color: MUTED, italic: true, after: 7 }); this.ops.push({ k: 'r', x: M + 2, y: y0, w: 3, h: this.y - y0 - 6, col: '#c9ccd3' }); }
    else if (b.k === 'hr') { this.space(4); this.ensure(10); this.ops.push({ k: 'l', x1: M, y1: this.y, x2: PW - M, y2: this.y, col: '#d8dae0' }); this.space(10); }
    else if (b.k === 'list') {
      for (const it of b.items) {
        const ind = 8 + it.lvl * 18; const lh = 11 * 1.5; this.ensure(lh + 2);
        this.ops.push({ k: 't', x: M + ind, y: this.y + 11.2, s: it.mark, f: this.font(11, {}), col: MUTED, sz: 11, w: this.width(it.mark, this.font(11)) });
        this.flow(it.runs, { size: 11, x: M + ind + 16, w: full - ind - 16, after: 2.5 });
      }
      this.space(4);
    }
    else if (b.k === 'code') {
      const sz = 9.3, lh = sz * 1.5, cw = this.width('M', this.font(sz, { c: true })); const per = Math.max(10, Math.floor((full - 16) / cw)); const rows = [];
      for (const ln of b.lines.length ? b.lines : ['']) { const t = ln.replace(/\t/g, '  '); if (!t) rows.push(''); for (let k = 0; k < t.length; k += per) rows.push(t.slice(k, k + per)); }
      this.space(2);
      for (const r of rows) { this.ensure(lh); this.ops.push({ k: 'r', x: M, y: this.y - 1, w: full, h: lh + 0.6, col: '#f2f3f5' }); this.ops.push({ k: 't', x: M + 8, y: this.y + sz * 1.05, s: r, f: this.font(sz, { c: true }), col: '#2a2a30', sz, w: this.width(r, this.font(sz, { c: true })), mono: true }); this.y += lh; }
      this.space(8);
    }
    else if (b.k === 'table') this.table(b);
  }
  table(b) {
    const cols = Math.max(b.head.length, ...b.rows.map((r) => r.length), 1), full = PW - 2 * M, sz = 9.8, pad = 5;
    const wts = Array.from({ length: cols }, (_, c) => Math.min(40, Math.max(6, ...[b.head, ...b.rows].map((r) => plain(r[c] || []).length))));
    const sum = wts.reduce((a, b2) => a + b2, 0); const cw = wts.map((x) => Math.max(40, (x / sum) * full)); const scale = full / cw.reduce((a, b2) => a + b2, 0); const widths = cw.map((x) => x * scale);
    const measureCell = (runs, w, bold) => { const sub = new Layout(); sub.flow(runs, { size: sz, w: w - 2 * pad, x: 0, bold, after: 0 }); return sub; };
    const drawRow = (cells, isHead) => {
      const subs = widths.map((w, c) => measureCell(cells[c] || [], w, isHead)); const hs = subs.map((s) => s.pages.length > 1 ? PH : s.y - M); const rh = Math.max(...hs, sz * 1.5) + 2 * pad - 2;
      this.ensure(rh); let x = M;
      for (let c = 0; c < cols; c++) {
        this.ops.push({ k: 'r', x, y: this.y, w: widths[c], h: rh, col: isHead ? '#eceef2' : '#ffffff', stroke: '#cfd2d9' });
        for (const op of subs[c].pages[0]) if (op.k === 't') this.ops.push({ ...op, x: x + pad + op.x, y: this.y + pad - 1 + (op.y - M) }); else if (op.k === 'r') this.ops.push({ ...op, x: x + pad + op.x, y: this.y + pad - 1 + (op.y - M) });
        x += widths[c];
      }
      this.y += rh;
    };
    this.space(2); drawRow(b.head, true); for (const r of b.rows) drawRow(r, false); this.space(10);
  }
}

// ---------- canvas pages + PDF ----------
const latin = (s) => { let o = ''; for (const ch of s) { const c = ch.codePointAt(0); if (c >= 32 && c <= 255) o += ch; else if (c === 8217 || c === 8216) o += "'"; else if (c === 8220 || c === 8221) o += '"'; else if (c === 8211 || c === 8212) o += '-'; else if (c === 8226) o += '*'; } return o; };
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const l1 = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const hex16 = (s) => { let h = 'FEFF'; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0'); return '<' + h + '>'; };

async function renderPage(ops, n, total, title, lay) {
  const cv = document.createElement('canvas'); cv.width = Math.round(PW * SCALE); cv.height = Math.round(PH * SCALE); const ctx = cv.getContext('2d');
  ctx.scale(SCALE, SCALE); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PW, PH); ctx.textBaseline = 'alphabetic';
  const text = [];
  for (const o of ops) {
    if (o.k === 'r') { ctx.fillStyle = o.col; ctx.fillRect(o.x, o.y, o.w, o.h); if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = 0.6; ctx.strokeRect(o.x, o.y, o.w, o.h); } }
    else if (o.k === 'l') { ctx.strokeStyle = o.col; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); ctx.stroke(); }
    else if (o.k === 't') { ctx.font = o.f; ctx.fillStyle = o.col; ctx.fillText(o.s, o.x, o.y); const lt = latin(o.s); if (lt.trim()) text.push({ ...o, lt }); }
  }
  ctx.font = `9px ${FONT}`; ctx.fillStyle = '#9a9ba3'; ctx.textAlign = 'center'; ctx.fillText(`${n} / ${total}`, PW / 2, PH - 26); ctx.textAlign = 'left'; ctx.fillText(title.slice(0, 60), M, PH - 26); ctx.textAlign = 'right'; ctx.fillText('Made with Outerspace', PW - M, PH - 26); ctx.textAlign = 'left';
  const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.92)); if (!blob) throw new Error('This browser could not create the page image.');
  let content = `q ${PW.toFixed(2)} 0 0 ${PH.toFixed(2)} 0 0 cm /Im0 Do Q\nBT 3 Tr\n`;
  for (const t of text) {
    const w1 = lay.width(t.lt, t.f), w2 = lay.width(t.lt, `${t.f.replace(/^(italic )?(bold )?[\d.]+px .*$/, '$1$2')}${t.sz}px Arial`.trim()) || 1;
    content += `/F1 ${t.sz.toFixed(1)} Tf ${Math.max(20, Math.min(300, (w1 / w2) * 100)).toFixed(1)} Tz 1 0 0 1 ${t.x.toFixed(2)} ${(PH - t.y).toFixed(2)} Tm (${esc(t.lt)}) Tj\n`;
  }
  content += 'ET\n';
  return { jpg: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height, content };
}
export async function markdownToPdf(markdown, { title = 'Document' } = {}) {
  const blocks = parseBlocks(markdown); const lay = new Layout(); let docTitle = title;
  if (blocks[0] && blocks[0].k === 'h' && blocks[0].n === 1) docTitle = plain(blocks[0].runs) || title;
  const when = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  if (!(blocks[0] && blocks[0].k === 'h' && blocks[0].n === 1)) { lay.flow([{ t: docTitle }], { size: 22, bold: true, lh: 1.3, after: 2 }); lay.flow([{ t: when }], { size: 9.5, color: MUTED, after: 12 }); }
  else { blocks.shift(); lay.flow([{ t: docTitle }], { size: 22, bold: true, lh: 1.3, after: 2 }); lay.flow([{ t: when }], { size: 9.5, color: MUTED, after: 6 }); lay.ops.push({ k: 'l', x1: M, y1: lay.y - 2, x2: PW - M, y2: lay.y - 2, col: '#d8dae0' }); lay.space(10); }
  for (const b of blocks) lay.block(b);
  const total = lay.pages.length; const rendered = [];
  for (let i = 0; i < total; i++) rendered.push(await renderPage(lay.pages[i], i + 1, total, docTitle, lay));
  // assemble
  const parts = []; let off = 0; const offsets = []; const add = (u8) => { parts.push(u8); off += u8.length; };
  const obj = (n, body) => { offsets[n] = off; add(l1(`${n} 0 obj\n`)); if (typeof body === 'string') add(l1(body)); else for (const p of body) add(typeof p === 'string' ? l1(p) : p); add(l1('\nendobj\n')); };
  add(l1('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
  const nPages = rendered.length; const pageObj = (i) => 5 + i * 3 + 2; const kids = rendered.map((_, i) => `${pageObj(i)} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${nPages} >>`); obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const d = new Date(); const pd = `D:${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  obj(4, `<< /Title ${hex16(docTitle)} /Producer (Outerspace) /Creator (Outerspace web) /CreationDate (${pd}) >>`);
  rendered.forEach((p, i) => {
    const im = 5 + i * 3, ct = im + 1, pg = im + 2;
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`, p.jpg, '\nendstream']);
    const cb = l1(p.content); obj(ct, [`<< /Length ${cb.length} >>\nstream\n`, cb, '\nendstream']);
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW.toFixed(2)} ${PH.toFixed(2)}] /Resources << /XObject << /Im0 ${im} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${ct} 0 R >>`);
  });
  const size = 5 + nPages * 3; const xref = off; let xr = `xref\n0 ${size}\n0000000000 65535 f \n`; for (let n = 1; n < size; n++) xr += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  add(l1(xr + `trailer\n<< /Size ${size} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return { blob: new Blob(parts, { type: 'application/pdf' }), pages: nPages, title: docTitle };
}
export const fileName = (t) => (String(t || 'outerspace').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'outerspace') + '.pdf';
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export const titleFrom = (md) => { const h = /^#{1,3}\s+(.+)$/m.exec(md || ''); return (h ? h[1] : String(md || '').replace(/[#*`>_-]/g, '').trim().split(/\n/)[0]).slice(0, 60) || 'Outerspace answer'; };
export function chatMarkdown(chat) {
  let s = `# ${chat.title}\n\n`;
  for (const m of chat.messages) { if (m.role === 'user') s += `**You:** ${m.text.replace(/\n/g, ' ')}\n\n`; else if (m.role === 'assistant') s += `${m.text}\n\n---\n\n`; else if (m.role === 'task') s += `**Phone task:** ${m.text}\n\n`; }
  return s;
}

export const PDF_REQUEST_HINT = 'The user wants a PDF document. Write the complete document now in Markdown: start with a "# Title" line, then headings (##), short paragraphs, bullet or numbered lists, and tables where useful. Do not say you cannot create PDFs: this app converts your Markdown into a PDF automatically. Output only the document itself, with no introduction or closing remarks.';
