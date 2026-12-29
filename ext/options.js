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
