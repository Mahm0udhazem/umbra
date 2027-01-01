'use strict';
const P = globalThis.UMBRA_PRESETS;
const root = document.documentElement;

function paint(preset) {
  const p = P[preset] || P.ember;
  const map = { bg: p.bg, panel: p.panel, line: p.line, fg: p.fg, muted: p.muted, accent: p.accent, accent2: p.accent2, art1: p.art1, art2: p.art2, ring: p.ring };
  for (const [k, v] of Object.entries(map)) root.style.setProperty('--' + k, v);
}

const stateEl = document.getElementById('state');
const offView = document.getElementById('offView');
const onView = document.getElementById('onView');
const log = document.getElementById('log');

function render(s) {
  paint(s.preset);
  const on = Boolean(s.assistantEnabled && s.apiKey);
  stateEl.textContent = on ? 'on' : (s.assistantEnabled ? 'on, no key' : 'off');
  offView.hidden = on;
  onView.hidden = !on;
}

chrome.runtime.sendMessage({ type: 'settings' }, (s) => {
  if (s) render(s);
});
chrome.storage.onChanged.addListener(() => {
  chrome.runtime.sendMessage({ type: 'settings' }, (s) => { if (s) render(s); });
});

function bubble(text, mine) {
  const d = document.createElement('div');
  d.className = 'msg ' + (mine ? 'me' : 'it');
  d.textContent = text;
  log.appendChild(d);
  d.scrollIntoView({ block: 'end' });
  return d;
}

const COMMANDS = { 'new tab': 'new', 'close tab': 'close', reload: 'reload', back: 'back', forward: 'forward' };

async function send(text) {
  if (!text) return;
  const cmd = COMMANDS[text.toLowerCase()];
  if (cmd) {
    await chrome.runtime.sendMessage({ type: 'command', cmd: cmd });
    bubble(text, true);
    bubble('Done.', false);
    return;
  }
  bubble(text, true);
  const withPage = document.getElementById('withPage').checked;
  const tab = await chrome.tabs.query({ active: true, currentWindow: true });
  const pending = bubble('…', false);
  chrome.runtime.sendMessage({ type: 'ask', question: text, withPage: withPage, tabId: tab[0] && tab[0].id }, (r) => {
    if (!r || !r.ok) {
      pending.className = 'msg err';
      pending.textContent = !r ? 'no answer' : r.error === 'off' ? 'The assistant is off.' : r.error === 'nokey' ? 'No key set.' : 'Request failed: ' + r.error;
      return;
    }
    pending.textContent = r.text || '(empty)';
  });
}

document.getElementById('askForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const el = document.getElementById('q');
  const v = el.value.trim();
  el.value = '';
  send(v);
});

document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => send(b.dataset.cmd === 'new' ? 'new tab' : b.dataset.cmd === 'close' ? 'close tab' : b.dataset.cmd)));
document.querySelectorAll('[data-call]').forEach((b) => b.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'call', id: b.dataset.call })));

// Voice: the browser's own recognizer when it is there, and an honest message when it is not.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const mic = document.getElementById('mic');
const micNote = document.getElementById('micNote');

// The browser's recogniser needs a speech service behind it, and a wrapped
// Chromium has none. Say which failure it was instead of going quiet, so the
// button never looks like it listened when it did not.
const MIC_ERRORS = {
  'audio-capture': 'No microphone was found.',
  network: 'This build has no speech service behind the recogniser.',
  'service-not-allowed': 'This build has no speech service behind the recogniser.',
  'not-allowed': 'Microphone permission was refused.',
  'no-speech': '',
};
function micSay(text) {
  if (micNote) micNote.textContent = text || '';
}

// Voice is deliberately off. Measured on the installed build: the recogniser
// exists and starts, and the only error reachable on a machine without a
// microphone is audio-capture, so nothing here has ever transcribed speech.
// Open-source Chromium ships without Google's speech API key, which is what the
// recogniser talks to, so the honest state is "not yet" rather than a button
// that looks like it is listening. The on-device model replaces this.
const VOICE_READY = false;

if (!SR) {
  mic.disabled = true;
  mic.textContent = 'Voice is not available in this build';
  micSay('This browser has no speech recogniser at all.');
} else if (!VOICE_READY) {
  mic.disabled = true;
  mic.textContent = 'Voice needs the on-device model';
  micSay('This Chromium has no speech service behind its recogniser, so the button stays off until the on-device model ships.');
} else {
  let rec = null;
  const start = () => {
    rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.onresult = (ev) => {
      const t = Array.from(ev.results).map((r) => r[0].transcript).join('').trim();
      document.getElementById('q').value = t;
      micSay('');
      if (ev.results[0].isFinal) send(t);
    };
    rec.onerror = (ev) => {
      mic.classList.remove('on');
      mic.textContent = 'Hold to talk';
      micSay(MIC_ERRORS[ev && ev.error] !== undefined ? MIC_ERRORS[ev.error] : 'Speech failed: ' + ((ev && ev.error) || 'unknown'));
    };
    rec.onend = () => { mic.classList.remove('on'); mic.textContent = 'Hold to talk'; };
    rec.start();
    mic.classList.add('on');
    mic.textContent = 'Listening…';
  };
  const stop = () => { if (rec) { rec.stop(); rec = null; } };
  mic.addEventListener('mousedown', start);
  mic.addEventListener('mouseup', stop);
  mic.addEventListener('mouseleave', stop);
}

// Forced dark: a per-site switch and a global one. The background worker holds the
// state; this only asks it and reflects the answer.
const darkSite = document.getElementById('darkSite');
const darkAll = document.getElementById('darkAll');
const darkHost = document.getElementById('darkHost');
function darkState() {
  chrome.runtime.sendMessage({ type: 'dark' }, (r) => {
    if (!r || !r.ok) {
      darkHost.textContent = 'no site here';
      return;
    }
    darkHost.textContent = r.host ? r.host : 'no site here';
    darkSite.checked = r.host ? r.off.indexOf(r.host) === -1 : false;
    darkSite.disabled = !r.host;
    darkAll.checked = Boolean(r.enabled);
  });
}
if (darkSite && darkAll) {
  darkSite.addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'dark', action: 'toggle-site' }, () => darkState());
  });
  darkAll.addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'dark', action: 'set', enabled: darkAll.checked }, () => darkState());
  });
  darkState();
}

// Blocking: same shape as the dark switch - one per-site control, state held by
// the background worker.
const blockSite = document.getElementById('blockSite');
const blockHost = document.getElementById('blockHost');
const blockRules = document.getElementById('blockRules');
function blockState() {
  chrome.runtime.sendMessage({ type: 'block' }, (r) => {
    if (!r || !r.ok) {
      blockHost.textContent = 'no site here';
      return;
    }
    blockHost.textContent = r.host ? r.host : 'no site here';
    blockSite.checked = r.host ? r.off.indexOf(r.host) === -1 : false;
    blockSite.disabled = !r.host;
  });
  if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.getEnabledRulesets) {
    chrome.declarativeNetRequest.getEnabledRulesets((ids) => {
      const on = (ids || []).join(', ') || 'none';
      fetch(chrome.runtime.getURL('rules/block-meta.json'))
        .then((r) => r.json())
        .then((m) => {
          if (blockRules) blockRules.textContent = 'ruleset ' + on + ' \u00b7 ' + m.rules + ' rules \u00b7 list dated ' + m.date;
        })
        .catch(() => { if (blockRules) blockRules.textContent = 'ruleset: ' + on; });
    });
  }
}
if (blockSite) {
  blockSite.addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'block', action: 'toggle-site' }, () => blockState());
  });
  blockState();
}
