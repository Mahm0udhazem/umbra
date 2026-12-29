'use strict';

const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_DIR = __dirname;
const IS_DEMO = process.argv.includes('--demo');
const IS_SMOKE = process.argv.includes('--smoke');
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

// ---------------------------------------------------------------- settings

const DEFAULTS = {
  theme: 'ember',
  tabSide: 'left',
  collapsed: false,
  searchEngine: 'https://duckduckgo.com/?q=%s',
  adblock: true,
  allowlist: [],
  assistant: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash-lite',
    apiKey: '',
  },
  calls: [
    { id: 'meet', label: 'Meet', url: 'https://meet.google.com/', glyph: 'video' },
    { id: 'wa', label: 'WhatsApp', url: 'https://web.whatsapp.com/', glyph: 'chat' },
    { id: 'teams', label: 'Teams', url: 'https://teams.microsoft.com/v2/', glyph: 'team' },
    { id: 'dc', label: 'Discord', url: 'https://discord.com/app', glyph: 'disc' },
  ],
  keywords: {
    meet: 'https://meet.google.com/',
    wa: 'https://web.whatsapp.com/',
    teams: 'https://teams.microsoft.com/v2/',
    dc: 'https://discord.com/app',
  },
};

let settingsPath = null;
let settings = JSON.parse(JSON.stringify(DEFAULTS));

function loadSettings() {
  settingsPath = path.join(app.getPath('userData'), 'settings.json');
  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    settings = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), raw);
  } catch {
    settings = JSON.parse(JSON.stringify(DEFAULTS));
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('settings save failed', err);
  }
}

function deepMerge(base, patch) {
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      base[k] = deepMerge(base[k], v);
    } else {
      base[k] = v;
    }
  }
  return base;
}

// ---------------------------------------------------------------- blocklist

const blocklist = new Set();
let blocklistSize = 0;

// cosmetic filters: hide the slots so a blocked ad does not leave an empty box
const cosmeticSelectors = [];
let cosmeticCss = '';

function loadCosmetic() {
  const file = path.join(APP_DIR, 'data', 'cosmetic.txt');
  try {
    const text = fs.readFileSync(file, 'utf8');
    for (const line of text.split('\n')) {
      const sel = line.trim();
      if (!sel || sel.startsWith('#')) continue;
      cosmeticSelectors.push(sel);
    }
    cosmeticCss = cosmeticSelectors.map((sel) => sel + ' { display: none !important; }').join('\n');
    console.log('cosmetic selectors:', cosmeticSelectors.length);
  } catch (err) {
    console.error('cosmetic list missing', err.message);
  }
}

function loadBlocklist() {
  const file = path.join(APP_DIR, 'data', 'blocklist.txt');
  try {
    const text = fs.readFileSync(file, 'utf8');
    for (const line of text.split('\n')) {
      const host = line.trim();
      if (!host || host.startsWith('#')) continue;
      blocklist.add(host);
    }
    blocklistSize = blocklist.size;
    console.log('blocklist hosts:', blocklistSize);
  } catch (err) {
    console.error('blocklist missing', err.message);
  }
}

function blockedHost(hostname) {
  if (!hostname) return false;
  let host = hostname.toLowerCase();
  if (blocklist.has(host)) return true;
  let dot = host.indexOf('.');
  while (dot !== -1) {
    host = host.slice(dot + 1);
    if (blocklist.has(host)) return true;
    dot = host.indexOf('.');
  }
  return false;
}

// ---------------------------------------------------------------- window + tabs

let win = null;
let nextTabId = 1;
const tabs = new Map(); // id -> { id, view, title, url, favicon, blocked, loading, error }
let order = [];
let activeId = null;
let viewport = { x: 0, y: 0, width: 0, height: 0 };

function chromeSend(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function snapshot() {
  return {
    activeId,
    order: [...order],
    tabs: order.map((id) => {
      const t = tabs.get(id);
      return { id, title: t.title, url: t.url, favicon: t.favicon, loading: t.loading, blocked: t.blocked, hidden: t.hidden };
    }),
    settings: publicSettings(),
    blocklistSize,
  };
}

function publicSettings() {
  return {
    theme: settings.theme,
    tabSide: settings.tabSide,
    collapsed: settings.collapsed,
    searchEngine: settings.searchEngine,
    adblock: settings.adblock,
    allowlist: settings.allowlist,
    calls: settings.calls,
    keywords: settings.keywords,
    assistant: {
      endpoint: settings.assistant.endpoint,
      model: settings.assistant.model,
      hasKey: Boolean(settings.assistant.apiKey),
    },
    blocklistSize,
  };
}

function newTabPage() {
  return 'file://' + path.join(APP_DIR, 'renderer', 'newtab.html') + '?theme=' + encodeURIComponent(settings.theme);
}

function normalizeUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return newTabPage();
  const kw = settings.keywords || {};
  const space = raw.indexOf(' ');
  const head = (space === -1 ? raw : raw.slice(0, space)).toLowerCase();
  const rest = space === -1 ? '' : raw.slice(space + 1).trim();
  if (kw[head]) {
    const base = kw[head];
    if (!rest) return base;
    if (head === 'meet') return base.replace(/\/$/, '') + '/' + rest.replace(/^\/+/, '');
    return base;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return raw;
  if (/^localhost(:\d+)?(\/|$)/.test(raw)) return 'http://' + raw;
  if (/^[^\s]+\.[^\s]{2,}(\/.*)?$/.test(raw) && !raw.includes(' ')) return 'https://' + raw;
  return settings.searchEngine.replace('%s', encodeURIComponent(raw));
}

function createTab(input, { activate = true } = {}) {
  const id = nextTabId++;
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      spellcheck: true,
      backgroundThrottling: true,
    },
  });
  const tab = { id, view, title: 'New tab', url: '', favicon: '', blocked: 0, hidden: 0, loading: false, cssKey: null };
  tabs.set(id, tab);
  order.push(id);
  win.contentView.addChildView(view);
  view.setVisible(false);

  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    createTab(url);
    return { action: 'deny' };
  });

  const update = (patch) => {
    Object.assign(tab, patch);
    chromeSend('tabs:update', snapshot());
  };

  wc.on('page-title-updated', (_e, title) => update({ title }));
  wc.on('page-favicon-updated', (_e, icons) => update({ favicon: icons && icons[0] ? icons[0] : '' }));
  wc.on('did-start-loading', () => update({ loading: true }));
  wc.on('did-stop-loading', () => update({ loading: false }));
  wc.on('did-navigate', (_e, url) => update({ url, blocked: 0 }));
  wc.on('did-finish-load', () => applyCosmetic(tab));
  wc.on('did-navigate-in-page', (_e, url) => {
    update({ url });
    applyCosmetic(tab);
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) update({ loading: false, error: desc });
  });
  wc.on('render-process-gone', () => update({ loading: false, error: 'tab crashed' }));

  wc.loadURL(normalizeUrl(input));
  if (activate) activateTab(id);
  else chromeSend('tabs:update', snapshot());
  return id;
}

function activateTab(id) {
  if (!tabs.has(id)) return;
  activeId = id;
  for (const [tid, t] of tabs) t.view.setVisible(tid === id);
  layoutActive();
  chromeSend('tabs:update', snapshot());
}

function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const idx = order.indexOf(id);
  order = order.filter((x) => x !== id);
  tabs.delete(id);
  try {
    win.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
  } catch {}
  if (activeId === id) {
    const next = order[Math.min(idx, order.length - 1)];
    if (next) activateTab(next);
    else {
      activeId = null;
      createTab(newTabPage());
      return;
    }
  }
  chromeSend('tabs:update', snapshot());
}

function cycleTab(delta) {
  if (!order.length) return;
  const idx = order.indexOf(activeId);
  const next = order[(idx + delta + order.length) % order.length];
  activateTab(next);
}

function layoutActive() {
  const tab = tabs.get(activeId);
  if (!tab) return;
  if (viewport.width < 40 || viewport.height < 40) return;
  tab.view.setBounds(viewport);
}

function applyCosmetic(tab) {
  if (!tab || !cosmeticCss) return;
  const wc = tab.view.webContents;
  const host = hostOf(tab.url);
  const on = settings.adblock && !(host && settings.allowlist.includes(host));
  if (!on) {
    if (tab.cssKey) {
      wc.removeInsertedCSS(tab.cssKey).catch(() => {});
      tab.cssKey = null;
    }
    tab.hidden = 0;
    chromeSend('tabs:update', snapshot());
    return;
  }
  wc.insertCSS(cosmeticCss, { cssOrigin: 'user' })
    .then((key) => {
      tab.cssKey = key;
      const sel = JSON.stringify(cosmeticSelectors.join(','));
      return wc.executeJavaScript(
        '(() => { try { return document.querySelectorAll(' + sel + ').length; } catch (e) { return 0; } })()'
      );
    })
    .then((count) => {
      tab.hidden = typeof count === 'number' ? count : 0;
      chromeSend('tabs:update', snapshot());
    })
    .catch(() => {});
}

function applyUserAgent() {
  app.userAgentFallback = CHROME_UA;
}

// ---------------------------------------------------------------- permissions + adblock

function wireSession(ses) {
  const mediaHosts = settings.calls.map((c) => {
    try {
      return new URL(c.url).hostname;
    } catch {
      return '';
    }
  });

  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    let host = '';
    try {
      host = new URL(details.requestingUrl).hostname;
    } catch {}
    if ((permission === 'media' || permission === 'display-capture') && mediaHosts.includes(host)) {
      return callback(true);
    }
    if (permission === 'clipboard-sanitized-write' || permission === 'fullscreen' || permission === 'pointerLock') {
      return callback(true);
    }
    callback(false);
  });

  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    let host = '';
    try {
      host = new URL(requestingOrigin).hostname;
    } catch {}
    if ((permission === 'media' || permission === 'display-capture') && mediaHosts.includes(host)) return true;
    if (permission === 'clipboard-sanitized-write' || permission === 'fullscreen' || permission === 'pointerLock') return true;
    return false;
  });

  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    if (!settings.adblock) return callback({});
    let hostname = '';
    try {
      hostname = new URL(details.url).hostname;
    } catch {
      return callback({});
    }
    // Never block the top-level document, and honour the per-site allowlist.
    if (details.resourceType === 'mainFrame') return callback({});
    const tab = tabForWebContents(details.webContentsId);
    if (tab) {
      const topHost = hostOf(tab.url);
      if (topHost && settings.allowlist.includes(topHost)) return callback({});
    }
    if (blockedHost(hostname)) {
      if (tab) {
        tab.blocked += 1;
        if (tab.blocked % 5 === 0) chromeSend('tabs:update', snapshot());
      }
      return callback({ cancel: true });
    }
    callback({});
  });
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function tabForWebContents(wcId) {
  for (const t of tabs.values()) if (t.view.webContents.id === wcId) return t;
  return null;
}

// ---------------------------------------------------------------- assistant

let asrPromise = null;

async function getAsr() {
  if (!asrPromise) {
    asrPromise = (async () => {
      const { pipeline, env } = await import('@xenova/transformers');
      env.localModelPath = path.join(APP_DIR, 'models');
      env.allowRemoteModels = false;
      env.cacheDir = path.join(app.getPath('userData'), 'model-cache');
      return pipeline('automatic-speech-recognition', 'whisper-tiny-en', { quantized: true });
    })();
  }
  return asrPromise;
}

async function pageContext() {
  const tab = tabs.get(activeId);
  if (!tab) return { title: '', url: '', text: '' };
  try {
    const info = await tab.view.webContents.executeJavaScript(
      `(() => { const t = document.body ? document.body.innerText : ''; return { title: document.title, url: location.href, text: (t || '').replace(/\\n{3,}/g, '\\n\\n').slice(0, 12000) }; })()`
    );
    return info;
  } catch {
    return { title: tab.title, url: tab.url, text: '' };
  }
}

const SYSTEM_PROMPT = [
  'You are Umbra, an assistant built into the user\'s browser.',
  'You can see the text of the page the user is on. Keep answers short and concrete.',
  'Never invent page content. If the page text does not contain the answer, say so.',
  'Never ask for passwords or payment details.',
].join(' ');

async function askModel(messages) {
  const { endpoint, model, apiKey } = settings.assistant;
  if (!apiKey) return { ok: false, error: 'No API key yet. Open Settings and paste your Gemini key.' };
  const url = endpoint.replace(/\/+$/, '') + '/chat/completions';
  const page = await pageContext();
  const sys = SYSTEM_PROMPT + '\n\nPage: ' + page.title + '\nURL: ' + page.url + '\n\n' + (page.text || '(no text)');
  const body = {
    model,
    temperature: 0.3,
    messages: [{ role: 'system', content: sys }, ...messages],
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
      body: JSON.stringify(body),
    });
    const raw = await res.text();
    if (!res.ok) return { ok: false, error: 'Model returned ' + res.status + ': ' + raw.slice(0, 300) };
    const json = JSON.parse(raw);
    const msg = json.choices && json.choices[0] && json.choices[0].message;
    if (!msg) return { ok: false, error: 'Model returned no message' };
    return { ok: true, text: (msg.content || '').trim(), page: { title: page.title, url: page.url } };
  } catch (err) {
    return { ok: false, error: 'Network error: ' + String(err.message || err) };
  }
}

// ---------------------------------------------------------------- app lifecycle

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    frame: false,
    backgroundColor: '#0b0d0c',
    show: false,
    title: 'Umbra',
    icon: path.join(APP_DIR, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadFile(path.join(APP_DIR, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('maximize', () => chromeSend('win:state', { maximized: true }));
  win.on('unmaximize', () => chromeSend('win:state', { maximized: false }));
  win.on('closed', () => {
    win = null;
  });
  createTab(newTabPage());
}

app.whenReady().then(() => {
  loadSettings();
  applyUserAgent();
  loadBlocklist();
  loadCosmetic();
  wireSession(session.defaultSession);
  registerIpc();
  if (IS_SMOKE) {
    runSmoke().catch((err) => {
      console.error('smoke failed', err);
      app.exit(1);
    });
    return;
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// ---------------------------------------------------------------- smoke run
// Proves on a fresh machine that the window opens, a tab loads, the blocker
// cancels a request, and the on-device speech model transcribes a known clip.
function decodeWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') throw new Error('not a wav');
  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      fmt = {
        channels: buf.readUInt16LE(body + 2),
        rate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      data = buf.subarray(body, body + size);
    }
    offset = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('wav missing fmt or data');
  if (fmt.bits !== 16) throw new Error('expected 16-bit wav, got ' + fmt.bits);
  const samples = new Float32Array(Math.floor(data.length / 2));
  for (let i = 0; i < samples.length; i++) samples[i] = data.readInt16LE(i * 2) / 32768;
  return { samples, rate: fmt.rate, channels: fmt.channels };
}

async function runSmoke() {
  const outDir = process.env.UMBRA_SMOKE_OUT || path.join(APP_DIR, 'smoke-out');
  fs.mkdirSync(outDir, { recursive: true });
  const report = { startedAt: new Date().toISOString(), steps: {} };
  const fail = (step, detail) => {
    report.steps[step] = { ok: false, detail };
    report.ok = false;
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
    console.error('SMOKE FAIL at', step, detail);
    app.exit(1);
  };

  createWindow();
  for (let i = 0; i < 40 && !win.isVisible(); i++) await new Promise((r) => setTimeout(r, 250));
  report.steps.window = {
    ok: true,
    visible: win.isVisible(),
    bounds: win.getBounds(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform + ' ' + process.arch,
  };
  if (!report.steps.window.bounds || report.steps.window.bounds.width < 400) return fail('window', 'window has no usable bounds');

  const smokeUrl = 'file://' + path.join(APP_DIR, 'smoke', 'page.html');
  const id = createTab(smokeUrl);
  const tab = tabs.get(id);
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 15000);
    tab.view.webContents.once('did-finish-load', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  await new Promise((r) => setTimeout(r, 2500));

  const title = tab.view.webContents.getTitle();
  const url = tab.view.webContents.getURL();
  report.steps.tab = { ok: Boolean(url && url.includes('smoke/page.html')), title, url, blocked: tab.blocked };
  if (!report.steps.tab.ok) return fail('tab', 'tab did not load the smoke page: ' + url);
  if (!(tab.blocked > 0)) return fail('blocker', 'no requests were blocked on the smoke page');

  // chrome UI surface
  const chromeShot = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, 'chrome-ui.png'), chromeShot.toPNG());
  report.steps.chromeCapture = {
    ok: chromeShot.getSize().width > 200,
    size: chromeShot.getSize(),
    file: 'chrome-ui.png',
  };

  // page surface
  const pageShot = await tab.view.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, 'page-view.png'), pageShot.toPNG());
  report.steps.pageCapture = {
    ok: pageShot.getSize().width > 200,
    size: pageShot.getSize(),
    file: 'page-view.png',
    viewBounds: tab.view.getBounds(),
  };

  // on-device speech
  try {
    const wav = decodeWav(fs.readFileSync(path.join(APP_DIR, 'smoke', 'jfk.wav')));
    const asr = await getAsr();
    const started = Date.now();
    const out = await asr(wav.samples);
    const text = (out.text || '').trim();
    report.steps.speech = {
      ok: /country/i.test(text),
      text,
      ms: Date.now() - started,
      sampleRate: wav.rate,
      seconds: +(wav.samples.length / wav.rate).toFixed(2),
    };
    if (!report.steps.speech.ok) console.error('speech text unexpected:', JSON.stringify(text));
  } catch (err) {
    report.steps.speech = { ok: false, detail: String(err.message || err) };
  }

  report.ok = Object.values(report.steps).every((s) => s.ok);
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log('SMOKE REPORT\n' + JSON.stringify(report, null, 2));
  app.exit(report.ok ? 0 : 1);
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---------------------------------------------------------------- ipc

function registerIpc() {
  ipcMain.handle('app:state', () => ({ ...snapshot(), isDemo: IS_DEMO, platform: process.platform }));

  ipcMain.on('ui:layout', (_e, rect) => {
    viewport = rect;
    layoutActive();
  });

  ipcMain.on('ui:overlay', (_e, open) => {
    const tab = tabs.get(activeId);
    if (tab) tab.view.setVisible(!open);
  });

  ipcMain.handle('tab:new', (_e, url) => createTab(url || newTabPage()));
  ipcMain.handle('tab:close', (_e, id) => closeTab(id));
  ipcMain.handle('tab:activate', (_e, id) => activateTab(id));
  ipcMain.handle('tab:cycle', (_e, delta) => cycleTab(delta));
  ipcMain.handle('tab:navigate', (_e, input) => {
    const tab = tabs.get(activeId);
    if (!tab) return null;
    const url = normalizeUrl(input);
    tab.view.webContents.loadURL(url);
    return url;
  });
  ipcMain.handle('tab:back', () => {
    const wc = tabs.get(activeId)?.view.webContents;
    if (wc && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  });
  ipcMain.handle('tab:forward', () => {
    const wc = tabs.get(activeId)?.view.webContents;
    if (wc && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  });
  ipcMain.handle('tab:reload', () => tabs.get(activeId)?.view.webContents.reload());
  ipcMain.handle('tab:stop', () => tabs.get(activeId)?.view.webContents.stop());

  ipcMain.handle('settings:get', () => publicSettings());
  ipcMain.handle('settings:set', (_e, patch) => {
    const beforeTheme = settings.theme;
    settings = deepMerge(settings, patch || {});
    saveSettings();
    if (patch && (patch.calls || patch.assistant)) wireSession(session.defaultSession);
    if (settings.theme !== beforeTheme) {
      const prefix = 'file://' + path.join(APP_DIR, 'renderer', 'newtab.html');
      for (const t of tabs.values()) {
        if ((t.url || '').startsWith(prefix)) t.view.webContents.loadURL(newTabPage());
      }
    }
    const activeTab = tabs.get(activeId);
    if (activeTab) applyCosmetic(activeTab);
    chromeSend('tabs:update', snapshot());
    return publicSettings();
  });

  ipcMain.handle('site:toggleAllow', () => {
    const tab = tabs.get(activeId);
    if (!tab) return publicSettings();
    const host = hostOf(tab.url);
    if (!host) return publicSettings();
    if (settings.allowlist.includes(host)) settings.allowlist = settings.allowlist.filter((h) => h !== host);
    else settings.allowlist.push(host);
    saveSettings();
    if (tab.cssKey) {
      tab.view.webContents.removeInsertedCSS(tab.cssKey).catch(() => {});
      tab.cssKey = null;
    }
    applyCosmetic(tab);
    chromeSend('tabs:update', snapshot());
    return publicSettings();
  });

  ipcMain.handle('call:open', (_e, id) => {
    const call = settings.calls.find((c) => c.id === id);
    if (!call) return null;
    const existing = [...tabs.values()].find((t) => hostOf(t.url) && hostOf(call.url) === hostOf(t.url));
    if (existing) {
      activateTab(existing.id);
      return existing.id;
    }
    return createTab(call.url);
  });

  ipcMain.handle('assistant:ask', async (_e, messages) => askModel(messages || []));

  ipcMain.handle('voice:transcribe', async (_e, audioBuffer) => {
    try {
      const asr = await getAsr();
      const audio = new Float32Array(audioBuffer);
      const started = Date.now();
      const out = await asr(audio);
      return { ok: true, text: (out.text || '').trim(), ms: Date.now() - started };
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  });

  ipcMain.handle('tab:scroll', (_e, dy) => {
    const tab = tabs.get(activeId);
    if (!tab) return null;
    return tab.view.webContents.executeJavaScript(`window.scrollBy(0, ${Number(dy) || 0}); true`);
  });

  ipcMain.handle('demo:voice', async () => {
    if (!IS_DEMO) return { ok: false, error: 'demo only' };
    const file = process.env.UMBRA_DEMO_AUDIO;
    if (!file) return { ok: false, error: 'no demo audio' };
    const buf = fs.readFileSync(file);
    const audio = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    const asr = await getAsr();
    const started = Date.now();
    const out = await asr(audio);
    return { ok: true, text: (out.text || '').trim(), ms: Date.now() - started };
  });

  ipcMain.handle('win:minimize', () => win && win.minimize());
  ipcMain.handle('win:maximize', () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.handle('win:close', () => win && win.close());
  ipcMain.handle('open:external', (_e, url) => shell.openExternal(url));
}
