'use strict';

const $ = (id) => document.getElementById(id);

const state = {
  tabs: [],
  activeId: null,
  settings: null,
  isDemo: false,
  messages: [],
  busy: false,
  rec: null,
};

const CALL_GLYPHS = {
  video: '<svg viewBox="0 0 20 20"><rect x="2.5" y="5.5" width="9.5" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M12 8.6l5-2.4v7.6l-5-2.4z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  chat: '<svg viewBox="0 0 20 20"><path d="M10 3.4a6.6 6.6 0 0 0-5.6 10.1L3.4 16.6l3.2-.9A6.6 6.6 0 1 0 10 3.4z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M7 8.6h6M7 11.4h4" stroke="currentColor" stroke-width="1.3"/></svg>',
  team: '<svg viewBox="0 0 20 20"><circle cx="7.4" cy="7.6" r="2.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.4 15.4c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="14" cy="8.4" r="1.7" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M12.6 12.2c2 .1 3.4 1.3 3.4 3.2" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
  disc: '<svg viewBox="0 0 20 20"><path d="M6.6 6.2h6.8a3 3 0 0 1 3 3v2.6a3 3 0 0 1-3 3H8.4l-2.6 2v-2.4a3 3 0 0 1-1.2-2.4V9.2a3 3 0 0 1 2-3z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8.2" cy="10.4" r="1" fill="currentColor"/><circle cx="11.8" cy="10.4" r="1" fill="currentColor"/></svg>',
};

// ---------------------------------------------------------------- rendering

function applyTheme() {
  const s = state.settings;
  const app = $('app');
  app.dataset.theme = s.theme;
  app.dataset.side = s.tabSide;
  app.dataset.collapsed = String(Boolean(s.collapsed));
  $('mark').src = `../assets/logo-${s.theme}.png`;
  $('sideLabel').textContent = 'Tabs: ' + s.tabSide;
  const glyph = $('sideGlyph');
  if (glyph) {
    if (s.tabSide === 'left') {
      glyph.setAttribute('x', '2.8');
    } else {
      glyph.setAttribute('x', '10');
    }
  }
}

function renderCalls() {
  const box = $('calls');
  box.textContent = '';
  for (const call of state.settings.calls) {
    const btn = document.createElement('button');
    btn.className = 'call';
    btn.dataset.label = call.label;
    btn.dataset.id = call.id;
    btn.title = call.label + ' (' + new URL(call.url).hostname + ')';
    btn.innerHTML = CALL_GLYPHS[call.glyph] || CALL_GLYPHS.chat;
    btn.addEventListener('click', () => window.umbra.openCall(call.id));
    box.appendChild(btn);
  }
}

function renderTabs() {
  const list = $('tablist');
  list.textContent = '';
  for (const tab of state.tabs) {
    const row = document.createElement('div');
    row.className = 'tab' + (tab.id === state.activeId ? ' active' : '');
    row.title = tab.title + (tab.url ? '\n' + tab.url : '');

    const fav = document.createElement('span');
    fav.className = 'favicon';
    if (tab.loading) {
      const sp = document.createElement('span');
      sp.className = 'spinner';
      fav.appendChild(sp);
    } else if (tab.favicon) {
      fav.style.backgroundImage = `url("${tab.favicon}")`;
    }
    row.appendChild(fav);

    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = tab.title || 'New tab';
    row.appendChild(label);

    const x = document.createElement('button');
    x.className = 'x';
    x.title = 'Close tab';
    x.textContent = '×';
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      window.umbra.tabClose(tab.id);
    });
    row.appendChild(x);

    row.addEventListener('click', () => window.umbra.tabActivate(tab.id));
    list.appendChild(row);
  }
  const active = state.tabs.find((t) => t.id === state.activeId);
  const blockedCount = active ? active.blocked || 0 : 0;
  const hiddenCount = active ? active.hidden || 0 : 0;
  $('blocked').textContent = hiddenCount ? blockedCount + '\u00b7' + hiddenCount : String(blockedCount);
  const shield = $('shield');
  shield.classList.toggle('on', Boolean(state.settings.adblock));
  shield.classList.toggle('off', !state.settings.adblock);
  shield.title = state.settings.adblock
    ? 'On this page: ' + blockedCount + ' requests blocked, ' + hiddenCount + ' ad slots hidden. Click to allow this site.'
    : 'Blocking is off. Click to block again.';
}

function setOmnibox(url) {
  const input = $('omnibox');
  if (document.activeElement === input) return;
  let display = url || '';
  if (display.startsWith('file://')) display = '';
  input.value = display;
  $('scheme').textContent = display.startsWith('https://') ? 'https' : display ? 'local' : 'umbra';
}

function render(next) {
  state.tabs = next.tabs;
  state.activeId = next.activeId;
  state.settings = next.settings;
  applyTheme();
  renderCalls();
  renderTabs();
  const active = next.tabs.find((t) => t.id === next.activeId);
  setOmnibox(active ? active.url : '');
  $('modelLabel').textContent = next.settings.assistant.model || 'no model';
  layout();
}

// ---------------------------------------------------------------- layout

let layoutScheduled = false;

function layout() {
  if (layoutScheduled) return;
  layoutScheduled = true;
  requestAnimationFrame(() => {
    layoutScheduled = false;
    const r = $('viewport').getBoundingClientRect();
    window.umbra.layout({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
  });
}

window.addEventListener('resize', layout);

// ---------------------------------------------------------------- chat

function addMsg(kind, text, tag) {
  const div = document.createElement('div');
  div.className = 'msg ' + kind;
  if (tag) {
    const t = document.createElement('span');
    t.className = 'tag';
    t.textContent = tag;
    div.appendChild(t);
  }
  div.appendChild(document.createTextNode(text));
  $('chat').appendChild(div);
  $('chat').scrollTop = $('chat').scrollHeight;
  return div;
}

async function ask(text) {
  if (!text || state.busy) return;
  state.busy = true;
  addMsg('user', text, 'you');
  state.messages.push({ role: 'user', content: text });
  const thinking = addMsg('sys', 'Thinking...', 'assistant');
  const res = await window.umbra.ask(state.messages);
  thinking.remove();
  if (!res.ok) {
    addMsg('err', res.error, 'error');
    state.busy = false;
    return;
  }
  addMsg('bot', res.text || '(empty)', 'assistant');
  state.messages.push({ role: 'assistant', content: res.text || '' });
  state.busy = false;
}

// ---------------------------------------------------------------- voice

const KEYWORD_CALLS = { meet: 'meet', whatsapp: 'wa', teams: 'teams', discord: 'dc' };

async function runCommand(text) {
  const t = text.trim().replace(/[.,!?]$/, '');
  const lower = t.toLowerCase();
  if (/^(new tab|new tap|open a new tab)$/.test(lower)) { await window.umbra.tabNew(); return 'Opened a new tab'; }
  if (/^(close tab|close this tab)$/.test(lower)) { await window.umbra.tabClose(state.activeId); return 'Closed the tab'; }
  if (/^(next tab)$/.test(lower)) { await window.umbra.tabCycle(1); return 'Next tab'; }
  if (/^(previous tab|last tab)$/.test(lower)) { await window.umbra.tabCycle(-1); return 'Previous tab'; }
  const call = lower.match(/^(?:open|go to|launch)\s+(?:the\s+)?(meet|meade|meat|whatsapp|whats|what's up|teams|discord|this cord)(?:\s+.*)?$/);
  if (call) {
    const map = { meet: 'meet', meade: 'meet', meat: 'meet', whatsapp: 'wa', whats: 'wa', "what's up": 'wa', teams: 'teams', discord: 'dc', 'this cord': 'dc' };
    await window.umbra.openCall(map[call[1]]);
    return 'Opened ' + call[1];
  }
  const search = lower.match(/^(?:search for|search|google) (.+)$/);
  if (search) { await window.umbra.navigate(search[1]); return 'Searching for ' + search[1]; }
  const go = t.match(/^(?:go to|open) (.+)$/i);
  if (go) { await window.umbra.navigate(go[1]); return 'Opening ' + go[1]; }
  if (/^scroll down$/.test(lower)) { await window.umbra.scroll(700); return 'Scrolled down'; }
  if (/^scroll up$/.test(lower)) { await window.umbra.scroll(-700); return 'Scrolled up'; }
  return null;
}

async function transcribeAndAct(buffer) {
  $('voiceState').textContent = 'Transcribing on device...';
  const res = await window.umbra.transcribe(buffer);
  if (!res.ok) {
    $('voiceState').textContent = 'Voice failed: ' + res.error;
    return;
  }
  const text = res.text || '';
  if (!text) {
    $('voiceState').textContent = 'Heard nothing usable. Try again closer to the mic.';
    return;
  }
  addMsg('sys', '"' + text + '"', 'you said · ' + res.ms + ' ms on device');
  const acted = await runCommand(text);
  if (acted) {
    addMsg('bot', acted, 'umbra');
    $('voiceState').textContent = 'On device. ' + acted + '.';
  } else {
    $('askInput').value = text;
    $('voiceState').textContent = 'On device. Not a command, so it is in the box ready to send.';
  }
}

async function startRecording() {
  if (state.rec) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const ctx = new AudioContext({ sampleRate: 16000 });
    const source = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    node.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    source.connect(node);
    node.connect(ctx.destination);
    state.rec = { stream, ctx, node, source, chunks, started: Date.now() };
    $('mic').classList.add('rec');
    $('voiceState').textContent = 'Listening... release to transcribe on device.';
  } catch (err) {
    $('voiceState').textContent = 'No microphone: ' + (err.message || err);
  }
}

async function stopRecording() {
  const rec = state.rec;
  if (!rec) return;
  state.rec = null;
  $('mic').classList.remove('rec');
  try {
    rec.node.disconnect();
    rec.source.disconnect();
    rec.stream.getTracks().forEach((t) => t.stop());
    await rec.ctx.close();
  } catch {}
  const total = rec.chunks.reduce((n, c) => n + c.length, 0);
  if (total < 1600) {
    $('voiceState').textContent = 'Too short. Hold the mic while you speak.';
    return;
  }
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of rec.chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  await transcribeAndAct(merged.buffer);
}

// ---------------------------------------------------------------- settings

function openSettings() {
  const s = state.settings;
  window.umbra.overlay(true);
  $('themeSelect').value = s.theme;
  $('model').value = s.assistant.model || '';
  $('endpoint').value = s.assistant.endpoint || '';
  $('search').value = s.searchEngine || '';
  $('adblock').checked = Boolean(s.adblock);
  $('apiKey').value = '';
  $('apiKey').placeholder = s.assistant.hasKey ? 'saved (paste to replace)' : 'AIza...';
  $('metaLine').textContent = `${s.blocklistSize} blocked hostnames · model: ${s.assistant.model} · key: ${s.assistant.hasKey ? 'saved' : 'none'}`;
  $('settings').classList.remove('hidden');
}

function closeSettings() {
  $('settings').classList.add('hidden');
  window.umbra.overlay(false);
}

async function saveSettings() {
  const patch = {
    theme: $('themeSelect').value,
    searchEngine: $('search').value.trim() || undefined,
    adblock: $('adblock').checked,
    assistant: {
      model: $('model').value.trim(),
      endpoint: $('endpoint').value.trim(),
    },
  };
  const key = $('apiKey').value.trim();
  if (key) patch.assistant.apiKey = key;
  const next = await window.umbra.setSettings(patch);
  state.settings = next;
  render({ tabs: state.tabs, activeId: state.activeId, settings: next });
  closeSettings();
}

// ---------------------------------------------------------------- wiring

window.umbra.onTabs((next) => render(next));

window.umbra.state().then((s) => {
  state.isDemo = s.isDemo;
  render(s);
});

$('newTab').addEventListener('click', () => window.umbra.tabNew());
$('collapse').addEventListener('click', async () => {
  const next = await window.umbra.setSettings({ collapsed: !state.settings.collapsed });
  state.settings = next;
  applyTheme();
  layout();
});
$('sideBtn').addEventListener('click', async () => {
  const side = state.settings.tabSide === 'left' ? 'right' : 'left';
  const next = await window.umbra.setSettings({ tabSide: side });
  state.settings = next;
  applyTheme();
  layout();
});
$('back').addEventListener('click', () => window.umbra.back());
$('forward').addEventListener('click', () => window.umbra.forward());
$('reload').addEventListener('click', () => window.umbra.reload());
$('shield').addEventListener('click', async () => {
  const next = await window.umbra.toggleAllow();
  state.settings = next;
  render({ tabs: state.tabs, activeId: state.activeId, settings: next });
  addMsg('sys', 'Site allowlist: ' + (next.allowlist.length ? next.allowlist.join(', ') : 'empty'), 'blocking');
});
$('settingsBtn').addEventListener('click', openSettings);
$('settingsClose').addEventListener('click', closeSettings);
$('cancelSettings').addEventListener('click', closeSettings);
$('saveSettings').addEventListener('click', saveSettings);

$('assistantBtn').addEventListener('click', () => {
  const panel = $('assistant');
  panel.classList.toggle('hidden');
  layout();
});
$('assistantClose').addEventListener('click', () => {
  $('assistant').classList.add('hidden');
  layout();
});

$('send').addEventListener('click', () => {
  const v = $('askInput').value.trim();
  $('askInput').value = '';
  if (v) ask(v);
});

$('askInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('send').click();
  }
});

$('mic').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  startRecording();
});
$('mic').addEventListener('pointerup', (e) => {
  e.preventDefault();
  stopRecording();
});
$('mic').addEventListener('pointerleave', () => {
  if (state.rec) stopRecording();
});

const omni = $('omnibox');
omni.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const v = omni.value.trim();
    if (!v) return;
    window.umbra.navigate(v);
    omni.blur();
  } else if (e.key === 'Escape') {
    omni.blur();
  }
});

omni.addEventListener('input', () => {
  const v = omni.value.trim().toLowerCase();
  const head = v.split(' ')[0];
  const kw = state.settings.keywords || {};
  $('kwHint').textContent = kw[head] ? '↵ ' + new URL(kw[head]).hostname : '';
});

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 't') { e.preventDefault(); window.umbra.tabNew(); }
  else if (mod && e.key.toLowerCase() === 'w') { e.preventDefault(); window.umbra.tabClose(state.activeId); }
  else if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); omni.focus(); omni.select(); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    $('assistantBtn').click();
    $('askInput').focus();
  } else if (mod && e.key === 'Tab') { e.preventDefault(); window.umbra.tabCycle(e.shiftKey ? -1 : 1); }
});

$('winMin').addEventListener('click', () => window.umbra.minimize());
$('winMax').addEventListener('click', () => window.umbra.maximize());
$('winClose').addEventListener('click', () => window.umbra.close());

// ---------------------------------------------------------------- demo hooks

window.__demo = {
  ready: () => Boolean(state.settings),
  setTheme: async (theme) => {
    const next = await window.umbra.setSettings({ theme });
    state.settings = next;
    render({ tabs: state.tabs, activeId: state.activeId, settings: next });
  },
  setSide: async (side) => {
    const next = await window.umbra.setSettings({ tabSide: side });
    state.settings = next;
    render({ tabs: state.tabs, activeId: state.activeId, settings: next });
  },
  openAssistant: () => {
    $('assistant').classList.remove('hidden');
    layout();
  },
  ask: (text) => ask(text),
  openSettings: () => openSettings(),
  voiceDemo: async () => {
    const res = await window.umbra.demoVoice();
    if (!res.ok) { addMsg('err', res.error, 'voice'); return; }
    addMsg('sys', '"' + res.text + '"', 'you said · ' + res.ms + ' ms on device');
    const acted = await runCommand(res.text);
    if (acted) addMsg('bot', acted, 'umbra');
  },
  say: async (text) => {
    addMsg('sys', '"' + text + '"', 'you said · on device');
    const acted = await runCommand(text);
    if (acted) addMsg('bot', acted, 'umbra');
  },
  tabs: () => state.tabs.map((t) => ({ id: t.id, title: t.title, url: t.url })),
};
