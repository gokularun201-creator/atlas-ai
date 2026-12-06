const { checkAccess, assertPublicHttps, safeFetch } = require('./_lib');

// Only these Atlas MCP tools can be called through the proxy.
const ALLOWED = new Set([
  'atlas_run_task', 'atlas_task_status', 'atlas_wait_task', 'atlas_answer',
  'atlas_steer_task', 'atlas_cancel_task', 'atlas_list_tasks', 'atlas_device_state',
]);
const KEYS = ['goal', 'conversation', 'request_id', 'task_id', 'timeout_s', 'text', 'limit'];

function cleanArgs(args) {
  const out = {};
  for (const k of KEYS) {
    const v = (args || {})[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'string') out[k] = v.slice(0, 4000);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  if (out.timeout_s) out.timeout_s = Math.min(Number(out.timeout_s) || 20, 20);
  return out;
}

function parseBody(text, contentType, id) {
  if ((contentType || '').includes('text/event-stream')) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (!data) continue;
      try { const m = JSON.parse(data); if (m.id === id) return m; } catch { /* skip */ }
    }
    return null;
  }
  try {
    const m = JSON.parse(text);
    return Array.isArray(m) ? m.find((x) => x.id === id) : m;
  } catch { return null; }
}

async function rpc(url, headers, body) {
  let r;
  try {
    r = await safeFetch(url.href, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (e) {
    if (/Private or local/.test(e.message)) throw e;
    throw new Error('Could not reach the endpoint. Check the URL, and that Atlas computer access or the gateway is on.');
  }
  if (r.status === 401 || r.status === 403) throw new Error('The endpoint rejected the token.');
  const text = await r.text();
  if (!r.ok) throw new Error(`Endpoint returned HTTP ${r.status}.`);
  const sessionId = r.headers.get('mcp-session-id') || undefined;
  if (body.id === undefined) return { sessionId };
  const message = parseBody(text, r.headers.get('content-type'), body.id);
  if (!message) throw new Error('Unexpected response from the endpoint.');
  if (message.error) throw new Error(message.error.message || 'MCP error.');
  return { message, sessionId };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
  if (!(await checkAccess(req, res))) return;

  const { endpoint, token, tool, args } = req.body || {};
  if (!endpoint || !token || !ALLOWED.has(tool)) {
    return res.status(400).json({ error: 'endpoint, token and an allowed tool are required.' });
  }
  let url;
  try { url = await assertPublicHttps(endpoint); } catch (e) { return res.status(400).json({ error: e.message }); }

  const base = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  try {
    const init = await rpc(url, base, {
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'atlas-ai-web', version: '1.0.0' } },
    });
    const h2 = { ...base, 'MCP-Protocol-Version': '2025-06-18', ...(init.sessionId ? { 'Mcp-Session-Id': init.sessionId } : {}) };
    await rpc(url, h2, { jsonrpc: '2.0', method: 'notifications/initialized' });
    const out = await rpc(url, h2, {
      jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: cleanArgs(args) },
    });
    const result = out.message.result || {};
    const text = (result.content || []).map((c) => c.text || '').join('\n');
    let data = text;
    try { data = JSON.parse(text); } catch { /* plain text */ }
    return res.status(200).json({ ok: !result.isError, data });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
};
