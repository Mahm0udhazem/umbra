'use strict';
const P = globalThis.UMBRA_PRESETS;
const root = document.documentElement;

function paint(preset) {
  const p = P[preset] || P.ember;
  const map = { bg: p.bg, panel: p.panel, line: p.line, fg: p.fg, muted: p.muted, accent: p.accent, accent2: p.accent2, art1: p.art1, art2: p.art2, ring: p.ring };
  for (const [k, v] of Object.entries(map)) root.style.setProperty('--' + k, v);
}

const grid = document.getElementById('presets');
let current = 'ember';

function draw() {
  grid.innerHTML = '';
  for (const [id, p] of Object.entries(P)) {
    const b = document.createElement('button');
    b.className = 'tile' + (id === current ? ' on' : '');
    b.innerHTML = '<div class="swatch" style="background:linear-gradient(120deg,' + p.accent + ',' + p.accent2 + ')"></div><b>' + p.name + '</b><span>' + p.note + '</span>';
    b.addEventListener('click', async () => {
      current = id;
      paint(id);
      draw();
      await chrome.storage.local.set({ preset: id });
      note('Preset saved.');
    });
    grid.appendChild(b);
  }
}

function note(text) {
  const el = document.getElementById('savedNote');
  el.textContent = text;
  setTimeout(() => { el.textContent = ''; }, 2200);
}

const enabled = document.getElementById('enabled');
const key = document.getElementById('key');
const endpoint = document.getElementById('endpoint');
const model = document.getElementById('model');

chrome.storage.local.get(['preset', 'assistantEnabled', 'apiKey', 'endpoint', 'model'], (s) => {
  current = s.preset || 'ember';
  paint(current);
  draw();
  enabled.checked = Boolean(s.assistantEnabled);
  key.value = s.apiKey || '';
  endpoint.value = s.endpoint || 'https://generativelanguage.googleapis.com/v1beta/openai';
  model.value = s.model || 'gemini-2.5-flash-lite';
});

enabled.addEventListener('change', async () => {
  await chrome.storage.local.set({ assistantEnabled: enabled.checked });
  note(enabled.checked ? 'Assistant on.' : 'Assistant off. Nothing is sent.');
});
key.addEventListener('change', async () => {
  await chrome.storage.local.set({ apiKey: key.value.trim() });
  note('Key saved.');
});
endpoint.addEventListener('change', async () => {
  await chrome.storage.local.set({ endpoint: endpoint.value.trim() });
  note('Endpoint saved.');
});
model.addEventListener('change', async () => {
  await chrome.storage.local.set({ model: model.value.trim() });
  note('Model saved.');
});

// Sync: a private gist the user owns. The token stays in this profile.
const syncToken = document.getElementById('syncToken');
const syncGist = document.getElementById('syncGist');
const syncNote = document.getElementById('syncNote');

function syncStatus() {
  chrome.runtime.sendMessage({ type: 'sync', action: 'status' }, (r) => {
    if (!r || !r.ok) return;
    if (r.gistId) syncGist.value = r.gistId;
    const head = r.hasToken ? 'Token saved. ' : 'No token yet. ';
    const when = r.lastAt ? 'Last sync ' + new Date(r.lastAt).toLocaleString() : 'Not synced yet.';
    syncNote.textContent = head + when;
  });
}

if (syncToken && syncGist) {
  syncToken.addEventListener('change', () => {
    const v = syncToken.value.trim();
    if (!v) return;
    syncNote.textContent = 'Checking the token\u2026';
    chrome.runtime.sendMessage({ type: 'sync', action: 'token', token: v }, (r) => {
      if (!r) {
        syncNote.textContent = 'No answer from the browser.';
        return;
      }
      if (r.ok) {
        syncToken.value = '';
        syncNote.textContent = r.login ? 'Token saved for ' + r.login + '.' : 'Token saved.';
        syncStatus();
        return;
      }
      syncNote.textContent =
        r.error === 'bad'
          ? 'GitHub rejected that token. Check it was copied whole and is not expired or revoked.'
          : r.error === 'scope'
            ? 'The token works but has no gist scope. Make a classic token with the gist box ticked.'
            : r.error === 'net'
              ? 'Could not reach GitHub from the browser. Check the connection and try again.'
              : 'GitHub answered ' + r.error + '. Nothing was saved.';
    });
  });
  syncGist.addEventListener('change', async () => {
    await chrome.storage.local.set({ syncGistId: syncGist.value.trim() });
    syncStatus();
  });
  document.getElementById('syncCreate').addEventListener('click', () => {
    syncNote.textContent = 'Making the gist\u2026';
    chrome.runtime.sendMessage({ type: 'sync', action: 'create' }, (r) => {
      syncNote.textContent = r && r.ok ? 'Gist made: ' + r.gistId : 'Could not make the gist: ' + ((r && r.error) || 'no answer');
      syncStatus();
    });
  });
  document.getElementById('syncNow').addEventListener('click', () => {
    syncNote.textContent = 'Syncing\u2026';
    chrome.runtime.sendMessage({ type: 'sync', action: 'now' }, (r) => {
      if (!r) {
        syncNote.textContent = 'No answer from the browser.';
        return;
      }
      syncNote.textContent = r.ok
        ? 'Synced. ' + (r.pulled ? r.pulled + ' item(s) came down. ' : 'Nothing newer came down. ')
        : 'Sync failed: ' + (r.error === 'notoken' ? 'add a token first' : r.error === 'nogist' ? 'make or paste a gist id first' : r.error);
      syncStatus();
    });
  });
  syncStatus();
}
