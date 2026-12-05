(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  // ---------- storage (always guarded) ----------
  function sget(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function sset(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  // ---------- theme ----------
  var root = document.documentElement;
  if (sget('atlas.theme')) root.setAttribute('data-theme', sget('atlas.theme'));
  $('themeBtn').onclick = function () {
    var dark = root.getAttribute('data-theme') === 'dark' ||
      (!root.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    var next = dark ? 'light' : 'dark';
    root.setAttribute('data-theme', next); sset('atlas.theme', next);
  };

  // ---------- access code ----------
  $('codeBtn').onclick = function () { $('codeInput').value = sget('atlas.code'); $('codeDlg').showModal(); };
  $('codeDlg').addEventListener('close', function () {
    if ($('codeDlg').returnValue === 'ok') sset('atlas.code', $('codeInput').value);
  });

  // ---------- routing ----------
  var VIEWS = ['home', 'agent', 'remote'];
  function route() {
    var h = (location.hash || '#home').slice(1);
    if (VIEWS.indexOf(h) < 0) h = 'home';
    VIEWS.forEach(function (v) { $(v).hidden = v !== h; });
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      if (a.getAttribute('data-nav') === h) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();

  // ---------- API helper ----------
  function api(path, body) {
    var headers = { 'Content-Type': 'application/json' };
    var code = sget('atlas.code');
    if (code) headers['x-atlas-code'] = code;
    return fetch(path, { method: 'POST', headers: headers, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error(j.error || ('Request failed (' + r.status + ')'));
          return j;
        });
      });
  }

  // ---------- Agent ----------
  var DEFAULT_MODELS = {
    anthropic: 'claude-sonnet-5-5', openai: 'gpt-4o-mini', gemini: 'gemini-2.5-flash',
    openrouter: 'openrouter/auto', groq: 'llama-3.3-70b-versatile', apinex: 'free/claude-sonnet-4.6', custom: ''
  };
  var history = [];
  $('provider').value = sget('atlas.provider') || 'anthropic';
  $('model').value = sget('atlas.model') || DEFAULT_MODELS[$('provider').value];
  $('baseUrl').value = sget('atlas.baseUrl');
  $('apiKey').value = sget('atlas.apiKey');
  $('system').value = sget('atlas.system') || 'You are Atlas, a concise and helpful AI agent.';
  function syncBase() { $('baseWrap').hidden = $('provider').value !== 'custom'; }
  syncBase();
  $('provider').onchange = function () {
    $('model').value = DEFAULT_MODELS[$('provider').value] || '';
    syncBase(); saveAgentCfg();
  };
  function saveAgentCfg() {
    sset('atlas.provider', $('provider').value); sset('atlas.model', $('model').value);
    sset('atlas.baseUrl', $('baseUrl').value); sset('atlas.apiKey', $('apiKey').value);
    sset('atlas.system', $('system').value);
  }
  ['model', 'baseUrl', 'apiKey', 'system'].forEach(function (id) { $(id).addEventListener('change', saveAgentCfg); });

  function bubble(role, text, plain) {
    var b = document.createElement('div');
    b.className = 'bubble ' + (role === 'user' ? 'user' : 'bot');
    b.textContent = text;
    if (role !== 'user' && text && !plain) {
      var acts = document.createElement('div'); acts.className = 'acts';
      var btn = document.createElement('button'); btn.className = 'ghost'; btn.textContent = 'Send to phone';
      btn.onclick = function () { $('goal').value = text.slice(0, 3500); location.hash = '#remote'; };
      acts.appendChild(btn); b.appendChild(acts);
    }
    $('chat').appendChild(b); b.scrollIntoView({ block: 'nearest' });
    return b;
  }

  function sendChat() {
    var text = $('msg').value.trim();
    if (!text) return;
    $('agentErr').textContent = '';
    if (!$('model').value.trim()) { $('agentErr').textContent = 'Enter a model id for this provider in Model settings.'; return; }
    if (!$('apiKey').value) { $('agentErr').textContent = 'Add your API key in Model settings first.'; return; }
    saveAgentCfg();
    history.push({ role: 'user', content: text });
    bubble('user', text); $('msg').value = '';
    var wait = bubble('bot', 'Thinking…', true); $('send').disabled = true;
    api('/api/chat', {
      provider: $('provider').value, model: $('model').value, apiKey: $('apiKey').value,
      baseUrl: $('baseUrl').value, system: $('system').value, messages: history
    }).then(function (j) {
      history.push({ role: 'assistant', content: j.reply });
      wait.remove(); bubble('bot', j.reply);
    }).catch(function (e) {
      history.pop(); wait.remove(); $('agentErr').textContent = e.message;
    }).then(function () { $('send').disabled = false; });
  }
  $('send').onclick = sendChat;
  $('msg').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendChat(); }
  });
  $('clear').onclick = function () { history = []; $('chat').textContent = ''; $('agentErr').textContent = ''; };

  // ---------- Phone remote ----------
  $('endpoint').value = sget('atlas.endpoint');
  $('token').value = sget('atlas.token');
  function saveRemoteCfg() { sset('atlas.endpoint', $('endpoint').value.trim()); sset('atlas.token', $('token').value.trim()); }
  ['endpoint', 'token'].forEach(function (id) { $(id).addEventListener('change', saveRemoteCfg); });

  function atlasApp(tool, args) {
    saveRemoteCfg();
    if (!$('endpoint').value.trim() || !$('token').value.trim()) {
      return Promise.reject(new Error('Enter the MCP endpoint and token first.'));
    }
    return api('/api/atlas', { endpoint: $('endpoint').value.trim(), token: $('token').value.trim(), tool: tool, args: args || {} });
  }
  function pretty(d) { return typeof d === 'string' ? d : JSON.stringify(d, null, 2); }
  function remoteErr(e) { $('remoteErr').textContent = e ? e.message : ''; }

  $('test').onclick = function () {
    remoteErr(null); $('testOut').textContent = 'Testing…';
    atlasApp('atlas_list_tasks', { limit: 1 }).then(function () { $('testOut').textContent = 'Connected ✓'; })
      .catch(function (e) { $('testOut').textContent = ''; remoteErr(e); });
  };

  var TERMINAL = ['done', 'failed', 'cancelled'];
  var currentTask = '', pollId = 0;

  function showTask(d) {
    var status = (d && d.status) || 'unknown';
    $('task').hidden = false;
    $('taskId').textContent = currentTask;
    $('status').textContent = status;
    $('status').className = 'badge ' + status;
    $('taskOut').textContent = pretty(d);
    $('answerBox').hidden = status !== 'waiting_for_answer';
    return status;
  }

  function poll(id) {
    if (id !== pollId || !currentTask) return;
    atlasApp('atlas_wait_task', { task_id: currentTask, timeout_s: 20 }).then(function (j) {
      if (id !== pollId) return;
      var status = showTask(j.data);
      if (TERMINAL.indexOf(status) < 0) setTimeout(function () { poll(id); }, status === 'waiting_for_answer' ? 3000 : 300);
    }).catch(function (e) { if (id === pollId) { remoteErr(e); setTimeout(function () { poll(id); }, 5000); } });
  }

  $('run').onclick = function () {
    var goal = $('goal').value.trim();
    if (!goal) return;
    remoteErr(null); $('run').disabled = true;
    atlasApp('atlas_run_task', { goal: goal, request_id: crypto.randomUUID() }).then(function (j) {
      var d = j.data || {};
      currentTask = d.task_id || d.id || '';
      if (!currentTask) { remoteErr(new Error('Atlas did not return a task id: ' + pretty(d))); return; }
      showTask(d); pollId += 1; poll(pollId);
    }).catch(remoteErr).then(function () { $('run').disabled = false; });
  };

  $('answerBtn').onclick = function () {
    var text = $('answer').value.trim();
    if (!text || !currentTask) return;
    atlasApp('atlas_answer', { task_id: currentTask, text: text }).then(function () { $('answer').value = ''; $('answerBox').hidden = true; })
      .catch(remoteErr);
  };
  $('cancel').onclick = function () {
    if (!currentTask) return;
    pollId += 1;
    atlasApp('atlas_cancel_task', { task_id: currentTask }).then(function (j) { showTask(j.data && j.data.status ? j.data : { status: 'cancelled' }); })
      .catch(remoteErr);
  };
  $('listBtn').onclick = function () {
    remoteErr(null);
    atlasApp('atlas_list_tasks', { limit: 10 }).then(function (j) { $('list').hidden = false; $('listOut').textContent = pretty(j.data); })
      .catch(remoteErr);
  };
})();
