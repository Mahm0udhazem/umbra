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
const ALLOW_RULE_ID = 1;

async function blockState() {
  const s = await chrome.storage.local.get(['blockOff']);
  return { off: Array.isArray(s.blockOff) ? s.blockOff : [] };
}

async function applyBlockSite(host, allowed) {
  const add = allowed && host
    ? [{ id: ALLOW_RULE_ID, priority: 100, action: { type: 'allowAllRequests' }, condition: { requestDomains: [host], resourceTypes: ['main_frame'] } }]
    : [];
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [ALLOW_RULE_ID], addRules: add });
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
