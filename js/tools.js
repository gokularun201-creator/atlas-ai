import { EXTRA_PROMPT, runExtra } from './tools-extra.js';
import * as st from './store.js';
import { uid } from './util.js';
import { phone } from './api.js';

export const AGENT_SYSTEM_PROMPT = `You are Outerspace Agent, a capable multi-step AI assistant with real tools.
You can use tools to search the web, read live web pages, compute exact math/statistics, create downloadable documents & websites (PDF, Word .docx/.doc, PowerPoint .pptx/.ppt, HTML, CSV, JSON, Markdown, SVG, TXT), manage the user's memory and scheduled tasks, and run actions on a connected Android phone.

To call a tool, output ONLY one or more fenced blocks using this exact format (no extra commentary outside the block when calling tools):
\`\`\`atlas_tool
{"tool": "tool_name", "args": {"param": "value"}}
\`\`\`

Available tools:
1. web_search — Search the web for current facts, news, docs, or URLs.
   args: {"query": "search terms"}
2. read_url — Fetch and read the text of a public https:// web page.
   args: {"url": "https://example.com"}
3. calculate — Evaluate math, trigonometry, or list stats (sum, avg, min, max, sqrt, pow, round, pi, e).
   args: {"expression": "(1250 * 0.18) + avg(10, 20, 30)"}
4. create_file — Create a downloadable file or website for the user (supports .pdf, .docx, .doc, .pptx, .ppt, .html, .md, .txt, .csv, .json, .svg, .js, .py, .css).
   - For .pdf, .docx, .doc: write rich, well-structured Markdown (# Title, executive summary, ## sections, Markdown tables, bullet lists, key takeaways).
   - For .pptx or .ppt: write structured slide Markdown separated by --- (Slide 1 = # Title and subtitle; each following slide = ## Slide Title + 3-5 concise bullets) OR JSON {"title":"...","slides":[{"title":"...","bullets":["..."]}]}.
   - For .html websites: write a complete, single-file responsive HTML5 + CSS + JS page (<!doctype html>, CSS custom properties, modern flexbox/grid layout, dark/light contrast, interactive JS sections, mobile-friendly, zero external CDN dependencies).
   args: {"filename": "report.pdf", "content": "# Title\\n\\n..."}
5. save_memory — Save an important user preference or fact to persistent memory.
   args: {"text": "User prefers concise bullet points"}
6. list_memories — List all saved memories.
   args: {}
7. create_task — Save a reusable or scheduled task.
   args: {"title": "Morning briefing", "goal": "Summarize top tech news", "time": "08:00", "days": [1,2,3,4,5]}
8. phone_action — Run a tool on the user's paired Android phone (atlas_run_task, atlas_list_tasks, atlas_device_state).
   args: {"tool": "atlas_run_task", "args": {"goal": "Open camera"}}

Rules:
- Use tools whenever live info, exact math, memory updates, or phone actions are needed.
- ONLY call create_file when the user EXPLICITLY asks to create, build, generate, export, or download a file/document/slides/website (e.g., PDF, Word .docx/.doc, PowerPoint .pptx, HTML website, CSV, JSON, SVG, code file). For normal questions, explanations, or guides, reply directly in chat text and do NOT call create_file.
- When the user DOES ask for a PDF, Word doc, PowerPoint deck, or HTML website, ALWAYS call create_file with complete, detailed, publication-ready content (never placeholders or "TODO").
- After receiving tool results, you may call more tools or write your final clear answer (with NO \`atlas_tool\` blocks).
- Write math in plain readable Unicode (e.g., √144 × 25 = 300), never raw LaTeX $...$ syntax.
- Never invent tool results or URLs you did not observe.` + EXTRA_PROMPT;

// ---------- CSP-safe recursive-descent math evaluator ----------
const MATH_FUNCS = {
  sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, exp: Math.exp,
  pow: Math.pow, min: Math.min, max: Math.max,
  sum: (...a) => a.reduce((s, x) => s + x, 0),
  avg: (...a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0),
};
const MATH_CONSTS = { pi: Math.PI, e: Math.E };

export function calcEval(expr) {
  const src = String(expr || '').trim();
  if (!src || src.length > 500) throw new Error('Expression must be 1–500 characters.');
  let i = 0;
  const peek = () => src[i] || '';
  const skip = () => { while (/\s/.test(peek())) i++; };

  function parseExpr() {
    let v = parseTerm();
    while (true) {
      skip();
      if (peek() === '+') { i++; v += parseTerm(); }
      else if (peek() === '-') { i++; v -= parseTerm(); }
      else break;
    }
    return v;
  }
  function parseTerm() {
    let v = parsePow();
    while (true) {
      skip();
      if (peek() === '*') { i++; v *= parsePow(); }
      else if (peek() === '/') { i++; const d = parsePow(); if (d === 0) throw new Error('Division by zero'); v /= d; }
      else if (peek() === '%') { i++; v %= parsePow(); }
      else break;
    }
    return v;
  }
  function parsePow() {
    const base = parseUnary();
    skip();
    if (peek() === '^' || (src[i] === '*' && src[i + 1] === '*')) {
      i += peek() === '^' ? 1 : 2;
      return Math.pow(base, parsePow());
    }
    return base;
  }
  function parseUnary() {
    skip();
    if (peek() === '+') { i++; return parseUnary(); }
    if (peek() === '-') { i++; return -parseUnary(); }
    return parsePrimary();
  }
  function parsePrimary() {
    skip();
    if (peek() === '(') {
      i++;
      const v = parseExpr();
      skip();
      if (peek() !== ')') throw new Error('Missing closing parenthesis');
      i++;
      return v;
    }
    const numM = src.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
    if (numM) { i += numM[0].length; return Number(numM[0]); }
    const idM = src.slice(i).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
    if (idM) {
      i += idM[0].length;
      const name = idM[0].toLowerCase();
      skip();
      if (peek() === '(') {
        const fn = MATH_FUNCS[name];
        if (!fn) throw new Error(`Unknown function: ${name}`);
        i++;
        const args = [];
        skip();
        if (peek() !== ')') {
          args.push(parseExpr());
          while (true) {
            skip();
            if (peek() === ',') { i++; args.push(parseExpr()); }
            else break;
          }
        }
        skip();
        if (peek() !== ')') throw new Error(`Missing ) in ${name}()`);
        i++;
        return fn(...args);
      }
      if (name in MATH_CONSTS) return MATH_CONSTS[name];
      throw new Error(`Unknown identifier: ${name}`);
    }
    throw new Error(`Unexpected character "${peek() || 'EOF'}" at position ${i}`);
  }

  const out = parseExpr();
  skip();
  if (i < src.length) throw new Error(`Unexpected trailing input at position ${i}`);
  if (!Number.isFinite(out)) throw new Error('Result is not a finite number');
  return Math.round(out * 1e12) / 1e12;
}

// ---------- Tool call parsing ----------
function findAtlasToolBlocks(text) {
  const src = String(text || '');
  const blocks = [];
  const openRe = /```atlas_tool[ \t]*\r?\n/gi;
  let m;
  while ((m = openRe.exec(src)) !== null) {
    const start = m.index;
    const bodyStart = m.index + m[0].length;
    const braceAt = src.indexOf('{', bodyStart);
    let end = -1;
    let inner = '';
    if (braceAt >= 0) {
      let depth = 0, inStr = false, esc = false;
      for (let i = braceAt; i < src.length; i++) {
        const ch = src[i];
        if (esc) { esc = false; continue; }
        if (inStr) {
          if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            inner = src.slice(braceAt, i + 1);
            const tail = src.slice(i + 1);
            const closeM = tail.match(/^[ \t]*\r?\n?```/);
            end = i + 1 + (closeM ? closeM[0].length : 0);
            break;
          }
        }
      }
    }
    if (end < 0) {
      const rest = src.slice(bodyStart);
      const closeLine = rest.match(/\r?\n```(?=[ \t]*(?:\r?\n|$))/);
      if (closeLine) {
        inner = rest.slice(0, closeLine.index).trim();
        end = bodyStart + closeLine.index + closeLine[0].length;
      } else {
        inner = rest.trim();
        end = src.length;
      }
    }
    blocks.push({ start, end, inner });
    openRe.lastIndex = Math.max(end, bodyStart);
  }
  return blocks;
}

function recoverCreateFile(raw) {
  if (!/["']?tool["']?\s*:\s*["']create_file["']/i.test(raw)) return null;
  const fnM = raw.match(/["']filename["']\s*:\s*"([^"\n]+)"/i);
  const cKey = raw.search(/["']content["']\s*:\s*"/i);
  if (cKey < 0) return null;
  let rest = raw.slice(cKey).replace(/^["']content["']\s*:\s*"/i, '');
  rest = rest.replace(/"\s*\}\s*\}?\s*$/, '');
  const content = rest.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  return { tool: 'create_file', args: { filename: fnM ? fnM[1] : 'index.html', content } };
}

export function parseToolCalls(text) {
  const calls = [];
  for (const b of findAtlasToolBlocks(text)) {
    const raw = b.inner.trim();
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.tool === 'string') {
        const rest = { ...obj };
        delete rest.tool;
        const args = obj.args && typeof obj.args === 'object' ? obj.args : rest;
        calls.push({ tool: obj.tool.trim(), args });
      }
    } catch {
      const rec = recoverCreateFile(raw);
      if (rec) calls.push(rec);
    }
  }
  return calls;
}

export function stripToolBlocks(text) {
  const src = String(text || '');
  const blocks = findAtlasToolBlocks(src);
  if (!blocks.length) return src.trim();
  let out = '', pos = 0;
  for (const b of blocks) {
    out += src.slice(pos, b.start);
    pos = b.end;
  }
  out += src.slice(pos);
  return out.trim();
}

export function toolSummary(name, args = {}) {
  switch (name) {
    case 'web_search': return { label: 'Search web', detail: String(args.query || '') };
    case 'read_url': return { label: 'Read web page', detail: String(args.url || '') };
    case 'calculate': return { label: 'Calculate', detail: String(args.expression || '') };
    case 'create_file': return { label: 'Create file', detail: String(args.filename || 'file.txt') };
    case 'save_memory': return { label: 'Save memory', detail: String(args.text || '').slice(0, 80) };
    case 'list_memories': return { label: 'Check memories', detail: 'Reading saved memories' };
    case 'create_task': return { label: 'Create task', detail: String(args.title || args.goal || '') };
    case 'phone_action': return { label: 'Phone action', detail: String(args.tool || 'atlas_run_task') };
    default: return { label: name, detail: '' };
  }
}

const MIME_MAP = {
  html: 'text/html', htm: 'text/html', csv: 'text/csv', json: 'application/json',
  md: 'text/markdown', txt: 'text/plain', svg: 'image/svg+xml', js: 'text/javascript',
  css: 'text/css', py: 'text/x-python', xml: 'application/xml',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const WEB_CACHE = new Map();
const WEB_CACHE_TTL = 5 * 60 * 1000;

async function callWebApi(payload) {
  const key = JSON.stringify(payload);
  const hit = WEB_CACHE.get(key);
  if (hit && Date.now() - hit.ts < WEB_CACHE_TTL) return hit.data;
  const r = await fetch('/api/web', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: key,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Web request failed (${r.status})`);
  if (WEB_CACHE.size >= 50) WEB_CACHE.delete(WEB_CACHE.keys().next().value);
  WEB_CACHE.set(key, { ts: Date.now(), data: j });
  return j;
}

export async function executeTool(name, args = {}, ctx = {}) {
  switch (name) {
    case 'web_search': {
      const q = String(args.query || args.q || args.search || args.keywords || '').trim();
      if (!q) throw new Error('query is required');
      const res = await callWebApi({ action: 'search', query: q });
      return {
        preview: `${res.results.length} result(s) for "${q}"`,
        output: JSON.stringify(res),
      };
    }
    case 'read_url': {
      const url = String(args.url || args.link || args.href || '').trim();
      if (!url) throw new Error('url is required');
      const res = await callWebApi({ action: 'read', url });
      const body = String(res.content || '').slice(0, 6000);
      return {
        preview: `${res.title || url} (${res.content.length} chars)`,
        output: `Title: ${res.title}\nURL: ${res.url}\n\n${body}`,
      };
    }
    case 'calculate': {
      const expr = String(args.expression || args.expr || args.formula || '').trim();
      const val = calcEval(expr);
      return { preview: `${expr} = ${val}`, output: String(val) };
    }
    case 'create_file': {
      let rawName = String(args.filename || args.name || args.file || 'outerspace-output.txt').replace(/[\\/:*?"<>|]/g, '_').trim() || 'outerspace-output.txt';
      const content = String(args.content ?? args.text ?? args.data ?? '');
      let ext = (rawName.split('.').pop() || 'txt').toLowerCase();
      if (ext === 'ppt') {
        rawName = rawName.replace(/\.ppt$/i, '.pptx');
        ext = 'pptx';
      }
      const kind = ext === 'pdf' ? 'pdf'
        : ext === 'docx' ? 'docx'
        : ext === 'doc' ? 'doc'
        : ext === 'pptx' ? 'pptx'
        : (ext === 'html' || ext === 'htm') ? 'html'
        : 'text';
      const file = {
        id: uid(),
        name: rawName,
        content,
        mime: MIME_MAP[ext] || 'text/plain',
        kind,
        isPdf: ext === 'pdf',
        bytes: new Blob([content]).size,
      };
      if (ctx.files) ctx.files.push(file);
      return {
        preview: `Created ${rawName} (${file.bytes} bytes)`,
        output: `File "${rawName}" (${kind.toUpperCase()}, ${file.bytes} bytes) created and attached for user download.`,
      };
    }
    case 'save_memory': {
      const text = String(args.text || args.memory || args.content || '').trim();
      if (!text) throw new Error('text is required');
      const mem = st.memory();
      if (!mem.some((m) => m.text.toLowerCase() === text.toLowerCase())) {
        mem.push({ id: uid(), text });
        st.save();
      }
      return { preview: `Saved: "${text.slice(0, 60)}"`, output: `Memory saved (${mem.length} total).` };
    }
    case 'list_memories': {
      const mem = st.memory();
      return {
        preview: `${mem.length} saved memor${mem.length === 1 ? 'y' : 'ies'}`,
        output: mem.length ? mem.map((m, idx) => `${idx + 1}. ${m.text}`).join('\n') : 'No memories saved yet.',
      };
    }
    case 'create_task': {
      const goal = String(args.goal || '').trim();
      if (!goal) throw new Error('goal is required');
      const title = String(args.title || goal.slice(0, 30)).trim();
      const time = typeof args.time === 'string' && /^\d{2}:\d{2}$/.test(args.time) ? args.time : '';
      const days = Array.isArray(args.days) ? args.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [0, 1, 2, 3, 4, 5, 6];
      st.saved().push({ id: uid(), title, goal, time, days: days.length ? days : [0, 1, 2, 3, 4, 5, 6], last: '' });
      st.save();
      return { preview: `Task "${title}" saved`, output: `Created task "${title}" (${time ? 'at ' + time : 'manual/saved'}).` };
    }
    case 'phone_action': {
      if (!st.phoneReady()) {
        return { preview: 'Phone not connected', output: 'Phone control is not configured. Ask the user to set it up under Settings → Phone control.' };
      }
      const tool = String(args.tool || 'atlas_device_state');
      const res = await phone(tool, args.args || {});
      return { preview: `${tool} completed`, output: typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2) };
    }
    default:
      return runExtra(name, args);
  }
}
