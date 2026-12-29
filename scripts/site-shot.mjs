import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--remote-debugging-port=9350', '--window-size=1280,1900', 'about:blank',
], { stdio: 'ignore' });
await sleep(2500);

const list = await (await fetch('http://127.0.0.1:9350/json/list')).json();
const target = list.find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
await new Promise((r) => ws.addEventListener('open', r));
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
  }
});
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params }));
});

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'file:///downloads/umbra-site/index.html' });
await sleep(1500);

const shot = async (name, fullHeight) => {
  if (fullHeight) {
    const { cssContentSize } = await send('Page.getLayoutMetrics');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: Math.ceil(cssContentSize.height), deviceScaleFactor: 1, mobile: false,
    });
    await sleep(400);
  }
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`/tmp/site-${name}.png`, Buffer.from(r.data, 'base64'));
  console.log('wrote', name);
};

await shot('ar-top', false);
const ev = await send('Runtime.evaluate', { expression: 'document.getElementById("lang").click(); document.documentElement.lang + "/" + document.documentElement.dir', returnByValue: true });
console.log('after toggle:', ev.result.value);
await sleep(600);
await shot('en-top', false);
const missing = await send('Runtime.evaluate', {
  expression: `Array.from(document.querySelectorAll('[data-i18n]')).filter(e => /[\\u0600-\\u06FF]/.test(e.textContent)).map(e => e.dataset.i18n).join(',')`,
  returnByValue: true,
});
console.log('keys still showing Arabic after toggle:', JSON.stringify(missing.result.value));
await shot('en-full', true);
ws.close();
chrome.kill('SIGKILL');
process.exit(0);
