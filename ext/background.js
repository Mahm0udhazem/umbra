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


// ---- Forced dark ---------------------------------------------------------
// Pages that ship no dark theme of their own get a filter-based dark pass, with
// a per-site off switch. The filter inverts and re-rotates the hue so photos and
// video come back looking normal.
const DARK_CSS = [
  // The html background has to be painted white here, because the filter inverts
  // whatever it paints: a dark colour would come back out light, and the text
  // would invert to near-white on a pale page.
  'html { filter: invert(1) hue-rotate(180deg) !important; background: #ffffff !important; min-height: 100% !important; }',
  'img, video, picture, canvas, iframe, svg, [style*="background-image"] {',
  '  filter: invert(1) hue-rotate(180deg) !important;',
  '}',
].join('\n');

async function darkSettings() {
  const s = await chrome.storage.local.get(['darkEnabled', 'darkOff']);
  return {
    enabled: s.darkEnabled === undefined ? true : Boolean(s.darkEnabled),
    off: Array.isArray(s.darkOff) ? s.darkOff : [],
  };
}

// The panel can be opened as its own tab or in the side panel, where the active
// tab is the panel itself. In that case fall back to the last real page in the
// window, so the switches still describe the site the user is looking at.
async function targetTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const t = tabs[0];
  if (t && /^https?:/i.test(t.url || '')) return t;
  const all = await chrome.tabs.query({ currentWindow: true });
  const pages = all.filter(function (x) { return /^https?:/i.test(x.url || ''); });
  pages.sort(function (a, b) { return (b.lastAccessed || 0) - (a.lastAccessed || 0); });
  return pages[0] || t || null;
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
}


async function pageIsLight(tabId) {
  try {
    const out = await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: function () {
        function lum(c) {
          const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || '');
          if (!m) return null;
          // Fully transparent is not black: it means the page has no background of
          // its own, which in practice means the white canvas.
          if (m[4] !== undefined && Number(m[4]) === 0) return null;
          return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
        }
        const body = document.body ? getComputedStyle(document.body).backgroundColor : '';
        const html = getComputedStyle(document.documentElement).backgroundColor;
        const lb = lum(body);
        const l = lb !== null ? lb : lum(html);
        if (l === null) return true;
        return l > 0.55;
      },
    });
    return out && out[0] ? Boolean(out[0].result) : true;
  } catch (e) {
    return true;
  }
}

async function applyDark(tabId, url) {
  if (!/^https?:/i.test(url || '')) return;
  const s = await darkSettings();
  const host = hostOf(url);
  const wanted = s.enabled && host && s.off.indexOf(host) === -1 && (await pageIsLight(tabId));
  try {
    if (wanted) {
      await chrome.scripting.insertCSS({ target: { tabId: tabId }, css: DARK_CSS, origin: 'USER' });
    } else {
      await chrome.scripting.removeCSS({ target: { tabId: tabId }, css: DARK_CSS, origin: 'USER' });
    }
  } catch (e) {}
}

chrome.tabs.onUpdated.addListener(function (tabId, info, tab) {
  if (info && info.status === 'complete' && tab && tab.url) applyDark(tabId, tab.url);
});


// ---- Blocking ------------------------------------------------------------
// The ruleset itself is generated at build time from data/blocklist.txt into
// rules/block.json and shipped inside the extension. This part only adds the
// per-site exception: an allowAllRequests rule for the current host, which wins
// over the block rules because its priority is higher.
// Two rules, because one is not enough: allowAllRequests only covers requests
// made *inside* a matching document, so the navigation to the site itself still
// has to be allowed by an allow rule. With only allowAllRequests the switch
// looked on and the site stayed blocked.
const ALLOW_RULE_IDS = [1, 2];

async function blockState() {
  const s = await chrome.storage.local.get(['blockOff']);
  return { off: Array.isArray(s.blockOff) ? s.blockOff : [] };
}

async function applyBlockSite(host, allowed) {
  const add = allowed && host
    ? [
        { id: 1, priority: 100, action: { type: 'allow' }, condition: { requestDomains: [host], resourceTypes: ['main_frame'] } },
        { id: 2, priority: 100, action: { type: 'allowAllRequests' }, condition: { requestDomains: [host], resourceTypes: ['main_frame', 'sub_frame'] } },
      ]
    : [];
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: ALLOW_RULE_IDS, addRules: add });
}

async function applyCosmetic(tabId, url) {
  if (!/^https?:/i.test(url || '')) return;
  const s = await blockState();
  const host = hostOf(url);
  const on = host && s.off.indexOf(host) === -1;
  try {
    const res = await fetch(chrome.runtime.getURL('rules/cosmetic.txt'));
    const text = await res.text();
    const css = text.split('\n').filter(function (l) { return l.trim() && l.trim()[0] !== '#'; }).join(',') + '{display:none !important}';
    if (on) {
      await chrome.scripting.insertCSS({ target: { tabId: tabId }, css: css, origin: 'USER' });
    } else {
      await chrome.scripting.removeCSS({ target: { tabId: tabId }, css: css, origin: 'USER' });
    }
  } catch (e) {}
}

chrome.tabs.onUpdated.addListener(function (tabId, info, tab) {
  if (info && info.status === 'complete' && tab && tab.url) applyCosmetic(tabId, tab.url);
});

// ---- Sync (a private gist the user owns) ---------------------------------
// The store is a private gist. A classic token with the gist scope is kept in
// this profile only. Per item last-writer-wins on a timestamp, a manual sync
// pulls what is newer, and a change pushes on its own. Nothing polls.
// The API key and everything about the assistant stay out of the gist.
const SYNC_FILE = 'umbra-sync.json';
const SYNC_KEYS = ['preset', 'darkEnabled', 'darkOff', 'blockOff'];

async function syncConfig() {
  const s = await chrome.storage.local.get(['syncToken', 'syncGistId', 'syncDoc', 'syncLastAt']);
  const doc = s.syncDoc && typeof s.syncDoc === 'object' && s.syncDoc.items ? s.syncDoc : { items: {} };
  return { token: s.syncToken || '', gistId: s.syncGistId || '', doc: doc, lastAt: s.syncLastAt || 0 };
}

function syncHeaders(token) {
  return {
    Authorization: 'token ' + token,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
}

async function gistRead(cfg) {
  const res = await fetch('https://api.github.com/gists/' + cfg.gistId, { headers: syncHeaders(cfg.token) });
  if (!res.ok) throw new Error('http ' + res.status);
  const gist = await res.json();
  const file = gist.files ? gist.files[SYNC_FILE] : null;
  if (!file || !file.content) return { items: {} };
  try {
    const parsed = JSON.parse(file.content);
    return parsed && parsed.items ? parsed : { items: {} };
  } catch (e) {
    throw new Error('badfile');
  }
}

async function gistWrite(cfg, doc) {
  const body = { files: {} };
  body.files[SYNC_FILE] = { content: JSON.stringify(doc, null, 1) };
  const res = await fetch('https://api.github.com/gists/' + cfg.gistId, {
    method: 'PATCH',
    headers: syncHeaders(cfg.token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('http ' + res.status);
  return true;
}

async function gistCreate(cfg) {
  const body = {
    description: 'UMBRA sync',
    public: false,
    files: {},
  };
  body.files[SYNC_FILE] = { content: JSON.stringify(cfg.doc, null, 1) };
  const res = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: syncHeaders(cfg.token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('http ' + res.status);
  const gist = await res.json();
  await chrome.storage.local.set({ syncGistId: gist.id, syncLastAt: Date.now() });
  return gist.id;
}

// A pasted token is checked with one call before it is stored, so the first
// attempt cannot half work: the call is the gists list, which fails for a bad
// token and for a token without the gist scope, and says which one it was.
async function syncCheckToken(token) {
  const t = String(token || '').trim();
  if (!t) return { ok: false, error: 'empty' };
  try {
    const res = await fetch('https://api.github.com/gists?per_page=1', { headers: syncHeaders(t) });
    if (res.ok) {
      let login = '';
      try {
        const who = await fetch('https://api.github.com/user', { headers: syncHeaders(t) });
        if (who.ok) {
          const u = await who.json();
          login = u.login || '';
        }
      } catch (e) {}
      return { ok: true, login: login };
    }
    if (res.status === 401) return { ok: false, error: 'bad' };
    if (res.status === 403 || res.status === 404) return { ok: false, error: 'scope' };
    return { ok: false, error: 'http ' + res.status };
  } catch (e) {
    return { ok: false, error: 'net' };
  }
}

let syncing = false;
let pushTimer = null;

async function syncNow() {
  const cfg = await syncConfig();
  if (!cfg.token) return { ok: false, error: 'notoken' };
  if (!cfg.gistId) return { ok: false, error: 'nogist' };
  syncing = true;
  try {
    const remote = await gistRead(cfg);
    const stored = await chrome.storage.local.get(SYNC_KEYS);
    const merged = { items: Object.assign({}, remote.items) };
    const patch = {};
    let pulled = 0;
    for (const k of SYNC_KEYS) {
      const l = cfg.doc.items[k] || { v: stored[k], t: 0 };
      const r = remote.items[k];
      const win = r && (r.t || 0) > (l.t || 0) ? r : l;
      merged.items[k] = win;
      if (win === r && JSON.stringify(stored[k]) !== JSON.stringify(r.v)) {
        patch[k] = r.v;
        pulled++;
      }
    }
    if (Object.keys(patch).length) await chrome.storage.local.set(patch);
    await chrome.storage.local.set({ syncDoc: merged, syncLastAt: Date.now() });
    await gistWrite(cfg, merged);
    return { ok: true, pulled: pulled, pushed: Object.keys(patch).length ? 0 : 1 };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  } finally {
    syncing = false;
  }
}

async function pushDoc() {
  const cfg = await syncConfig();
  if (!cfg.token || !cfg.gistId) return;
  try {
    await gistWrite(cfg, cfg.doc);
    await chrome.storage.local.set({ syncLastAt: Date.now() });
  } catch (e) {}
}

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local' || syncing) return;
  const keys = SYNC_KEYS.filter(function (k) { return changes[k]; });
  if (!keys.length) return;
  (async function () {
    const cfg = await syncConfig();
    for (const k of keys) cfg.doc.items[k] = { v: changes[k].newValue, t: Date.now() };
    await chrome.storage.local.set({ syncDoc: cfg.doc });
    if (!cfg.token || !cfg.gistId) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { pushDoc(); }, 3000);
  })();
});

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  (async function () {
    if (msg.type === 'ask') {
      const pageText = msg.withPage ? await pageTextOf(msg.tabId) : '';
      reply(await ask({ question: msg.question, pageText: pageText }));
      return;
    }
    if (msg.type === 'block') {
      const t = await targetTab();
      const s = await blockState();
      if (msg.action === 'toggle-site') {
        const host = t && t.url ? hostOf(t.url) : '';
        if (!host) {
          reply({ ok: false, error: 'nohost' });
          return;
        }
        const off = s.off.indexOf(host) === -1 ? s.off.concat([host]) : s.off.filter(function (h) { return h !== host; });
        await chrome.storage.local.set({ blockOff: off });
        const allowed = off.indexOf(host) !== -1;
        await applyBlockSite(host, allowed);
        if (t) await applyCosmetic(t.id, t.url);
        reply({ ok: true, host: host, blocking: !allowed });
        return;
      }
      reply({ ok: true, off: s.off, host: t && t.url ? hostOf(t.url) : '' });
      return;
    }
    if (msg.type === 'dark') {
      const t = await targetTab();
      const s = await darkSettings();
      if (msg.action === 'toggle-site') {
        const host = t && t.url ? hostOf(t.url) : '';
        if (!host) {
          reply({ ok: false, error: 'nohost' });
          return;
        }
        const off = s.off.indexOf(host) === -1 ? s.off.concat([host]) : s.off.filter(function (h) { return h !== host; });
        await chrome.storage.local.set({ darkOff: off });
        if (t) await applyDark(t.id, t.url);
        reply({ ok: true, host: host, darkOn: off.indexOf(host) === -1 });
        return;
      }
      if (msg.action === 'set') {
        await chrome.storage.local.set({ darkEnabled: Boolean(msg.enabled) });
        reply({ ok: true, enabled: Boolean(msg.enabled) });
        return;
      }
      reply({ ok: true, enabled: s.enabled, off: s.off, host: t && t.url ? hostOf(t.url) : '' });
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
      const t = await targetTab();
      if (msg.cmd === 'new') await chrome.tabs.create({});
      else if (msg.cmd === 'close' && t) await chrome.tabs.remove(t.id);
      else if (msg.cmd === 'reload' && t) await chrome.tabs.reload(t.id);
      else if (msg.cmd === 'back' && t) await chrome.tabs.goBack(t.id).catch(function () {});
      else if (msg.cmd === 'forward' && t) await chrome.tabs.goForward(t.id).catch(function () {});
      reply({ ok: true });
      return;
    }
    if (msg.type === 'sync') {
      if (msg.action === 'status') {
        const cfg = await syncConfig();
        reply({ ok: true, hasToken: Boolean(cfg.token), gistId: cfg.gistId, lastAt: cfg.lastAt, items: Object.keys(cfg.doc.items).length });
        return;
      }
      if (msg.action === 'token') {
        const r = await syncCheckToken(msg.token);
        if (r.ok) {
          await chrome.storage.local.set({ syncToken: String(msg.token).trim() });
          reply({ ok: true, login: r.login });
        } else {
          reply({ ok: false, error: r.error });
        }
        return;
      }
      if (msg.action === 'now') {
        reply(await syncNow());
        return;
      }
      if (msg.action === 'create') {
        const cfg = await syncConfig();
        if (!cfg.token) {
          reply({ ok: false, error: 'notoken' });
          return;
        }
        try {
          const id = await gistCreate(cfg);
          reply({ ok: true, gistId: id });
        } catch (e) {
          reply({ ok: false, error: String(e && e.message ? e.message : e) });
        }
        return;
      }
      reply({ ok: false, error: 'unknown' });
      return;
    }
    reply({ ok: false, error: 'unknown' });
  })();
  return true;
});

// ---- Omnibox -------------------------------------------------------------
// One keyword, "umbra", with the call shortcuts as sub-commands: "wa <text>"
// opens WhatsApp with the text ready to send, "meet", "teams" and "dc" open the
// call pages, and anything else goes to the search engine.
const SEARCH_URL = 'https://www.google.com/search?q=';

function openFromOmnibox(url, disposition) {
  if (disposition === 'currentTab') return chrome.tabs.update({ url: url });
  if (disposition === 'newBackgroundTab') return chrome.tabs.create({ url: url, active: false });
  return chrome.tabs.create({ url: url });
}

function omniboxTarget(text) {
  const raw = (text || '').trim();
  const lower = raw.toLowerCase();
  const sp = lower.indexOf(' ');
  const head = sp === -1 ? lower : lower.slice(0, sp);
  const rest = sp === -1 ? '' : raw.slice(sp + 1).trim();
  if (head === 'wa') {
    return { url: rest ? 'https://web.whatsapp.com/send?text=' + encodeURIComponent(rest) : CALLS.wa, what: rest ? 'WhatsApp message' : 'WhatsApp' };
  }
  if (head === 'meet' || head === 'teams' || head === 'dc') {
    return { url: CALLS[head], what: head === 'meet' ? 'Google Meet' : head === 'teams' ? 'Microsoft Teams' : 'Discord' };
  }
  if (!raw) return null;
  return { url: SEARCH_URL + encodeURIComponent(raw), what: 'search' };
}

if (chrome.omnibox) {
  chrome.omnibox.setDefaultSuggestion({
    description: 'UMBRA: wa <text>, meet, teams, dc, or type a search',
  });
  chrome.omnibox.onInputChanged.addListener(function (text, suggest) {
    const t = (text || '').trim().toLowerCase();
    const out = [];
    if (!t) {
      out.push({ content: 'wa ', description: 'WhatsApp: wa <text> sends it ready to go' });
      out.push({ content: 'meet', description: 'Open Google Meet' });
      out.push({ content: 'teams', description: 'Open Microsoft Teams' });
      out.push({ content: 'dc', description: 'Open Discord' });
    } else if (t === 'wa' || t.indexOf('wa ') === 0) {
      out.push({ content: text, description: 'Send on WhatsApp: ' + (text.slice(2).trim() || '(open WhatsApp)') });
    } else {
      out.push({ content: text, description: 'Search for: ' + text });
      out.push({ content: 'wa ' + text, description: 'Send on WhatsApp: ' + text });
    }
    suggest(out);
  });
  chrome.omnibox.onInputEntered.addListener(function (text, disposition) {
    const target = omniboxTarget(text);
    if (target) openFromOmnibox(target.url, disposition);
  });
}
