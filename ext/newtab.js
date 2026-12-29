'use strict';
const P = globalThis.UMBRA_PRESETS;
const root = document.documentElement;

function apply(preset) {
  const p = P[preset] || P.ember;
  for (const [k, v] of Object.entries(p)) root.style.setProperty('--' + k, v);
  root.style.setProperty('--accent', p.accent);
  root.style.setProperty('--accent2', p.accent2);
  root.style.setProperty('--art1', p.art1);
  root.style.setProperty('--art2', p.art2);
  root.style.setProperty('--ring', p.ring);
  root.style.setProperty('--bg', p.bg);
  root.style.setProperty('--fg', p.fg);
  root.style.setProperty('--muted', p.muted);
  root.style.setProperty('--panel', p.panel);
  root.style.setProperty('--line', p.line);
  root.style.setProperty('--panel-2', p.panel);
}

const forced = new URLSearchParams(location.search).get('preset');
const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
if (hasExt) {
  chrome.storage.local.get(['preset'], (s) => apply(forced || s.preset || 'ember'));
} else {
  apply(forced || 'ember');
}
if (hasExt) {
chrome.storage.onChanged.addListener((c) => {
  if (c.preset) apply(c.preset.newValue);
});
}

const KEYWORDS = {
  meet: 'https://meet.google.com/',
  wa: 'https://web.whatsapp.com/',
  teams: 'https://teams.microsoft.com/v2/',
  dc: 'https://discord.com/app',
};

document.getElementById('search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = document.getElementById('q').value.trim();
  if (!q) return;
  const k = KEYWORDS[q.toLowerCase()];
  if (k) { location.href = k; return; }
  location.href = 'https://duckduckgo.com/?q=' + encodeURIComponent(q);
});
