'use strict';
importScripts('presets.js');

const DEFAULTS = {
  preset: 'ember',
  assistantEnabled: false,
  apiKey: '',
  model: 'gemini-2.5-flash-lite',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
};

async function getSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...stored };
}

chrome.runtime.onInstalled.addListener(async () => {
  const s = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const patch = {};
  for (const k of Object.keys(DEFAULTS)) if (s[k] === undefined) patch[k] = DEFAULTS[k];
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
});

// A tab opened before the extension registered its new tab override shows the
// browser's own page. Reload those once the worker is up, so the first window is
// ours too.
async function fixStaleNewTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (t.url && t.url.startsWith('chrome://newtab')) {
        await chrome.tabs.update(t.id, { url: 'chrome://newtab/' }).catch(function () {});
      }
    }
  } catch (e) {}
}

chrome.runtime.onStartup.addListener(fixStaleNewTabs);
chrome.runtime.onInstalled.addListener(fixStaleNewTabs);
setTimeout(fixStaleNewTabs, 1200);

chrome.commands.onCommand.addListener(async (name) => {
  if (name !== 'open-assistant') return;
  const win = await chrome.windows.getCurrent();
  if (chrome.sidePanel && chrome.sidePanel.open) {
    await chrome.sidePanel.open({ windowId: win.id });
  } else {
    await chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
  }
});

// The assistant is the only thing that talks to the network, and it does not
// exist until the key is set and the switch is on.
async function ask({ question, pageText }) {
  const s = await getSettings();
  if (!s.assistantEnabled) return { ok: false, error: 'off' };
  if (!s.apiKey) return { ok: false, error: 'nokey' };
  const body = {
    model: s.model,
    messages: [
      { role: 'system', content: 'You are UMBRA, a terse browser assistant. Answer in plain prose, at most 120 words.' },
      { role: 'user', content: pageText ? 'Page text:\n' + pageText + '\n\nQuestion: ' + question : question },
    ],
  };
  try {
    const res = await fetch(s.endpoint.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.apiKey },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { ok: false, error: 'http ' + res.status };
    const json = await res.json();
    const text = json && json.choices && json.choices[0] ? json.choices[0].message.content : '';
    return { ok: true, text };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}

async function pageTextOf(tabId) {
  try {
    const out = await chrome.scripting.executeScript({
      target: { tabId },
      func: function () { return document.body ? document.body.innerText.slice(0, 12000) : ''; },
    });
    return out && out[0] ? out[0].result || '' : '';
  } catch (e) {
    return '';
  }
}

const CALLS = {
  meet: 'https://meet.google.com/',
  wa: 'https://web.whatsapp.com/',
  teams: 'https://teams.microsoft.com/v2/',
  dc: 'https://discord.com/app',
};

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  (async function () {
    if (msg.type === 'ask') {
      const pageText = msg.withPage ? await pageTextOf(msg.tabId) : '';
      reply(await ask({ question: msg.question, pageText: pageText }));
      return;
    }
    if (msg.type === 'settings') {
      reply(await getSettings());
      return;
    }
    if (msg.type === 'call') {
      const url = CALLS[msg.id];
      if (url) await chrome.tabs.create({ url: url });
      reply({ ok: Boolean(url) });
      return;
    }
    if (msg.type === 'command') {
      const tab = await chrome.tabs.query({ active: true, currentWindow: true });
      const t = tab[0];
      if (msg.cmd === 'new') await chrome.tabs.create({});
      else if (msg.cmd === 'close' && t) await chrome.tabs.remove(t.id);
      else if (msg.cmd === 'reload' && t) await chrome.tabs.reload(t.id);
      else if (msg.cmd === 'back' && t) await chrome.tabs.goBack(t.id).catch(function () {});
      else if (msg.cmd === 'forward' && t) await chrome.tabs.goForward(t.id).catch(function () {});
      reply({ ok: true });
      return;
    }
    reply({ ok: false, error: 'unknown' });
  })();
  return true;
});
