// Drives the Umbra app under Xvfb, takes real screenshots of the running window,
// and serves the local test pages plus a stub model endpoint.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const ROOT = '/downloads/umbra';
const OUT = '/downloads/umbra-shots';
const DISPLAY = ':95';
const CDP = 9334;
const STUB = 8899;
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const article = `<!doctype html><html><head><meta charset="utf-8"><title>Hollow Reach 1.4 patch notes</title>
<style>body{margin:0;background:#0f1214;color:#e6e9ee;font:15px/1.65 Georgia,serif}
.wrap{max-width:760px;margin:0 auto;padding:48px 28px}h1{font-size:32px;line-height:1.2;margin:0 0 6px}
.meta{color:#7d8a95;font:12px/1.4 system-ui;margin-bottom:26px}
h2{font-size:19px;margin:28px 0 8px;color:#cfe3d8}p{margin:0 0 14px}
.hl{background:#1a2226;border-left:3px solid #3fae7a;padding:12px 14px;margin:18px 0;font:14px/1.6 system-ui}
ul{margin:0 0 14px 18px}li{margin:4px 0}code{background:#1a2024;padding:1px 5px;border-radius:4px;font-size:13px}</style></head>
<body><div class="wrap">
<h1>Hollow Reach 1.4: the Umbra Spire</h1>
<div class="meta">Patch notes · 28 December 2026 · 4 min read</div>
<p>Hollow Reach 1.4 lands tonight. The headline is the Umbra Spire, a new night-time arena the studio calls the hardest encounter it has shipped.</p>
<div class="hl">The Spire is a five-floor climb with no checkpoints. Light sources are limited to what you carry, and the fog thickens as the floors go up.</div>
<h2>Stamina rework</h2>
<p>Stamina no longer regenerates while sprinting. Dodging costs 18% of the bar, down from 25%, and the recovery delay drops from 1.2s to 0.8s. Heavy attacks now interrupt recovery entirely.</p>
<ul><li>Dodge cost: 25% to 18%</li><li>Recovery delay: 1.2s to 0.8s</li><li>Sprint regen: removed</li></ul>
<h2>Balance and fixes</h2>
<p>Twelve weapons adjusted, mostly downward. The Reaver's charged shot loses 8% damage but keeps its stagger. Cross-play invites no longer drop when the host changes map.</p>
<p>Full list on the studio's site. Servers come down at 02:00 UTC and should be back within two hours.</p>
</div></body></html>`;

const docs = `<!doctype html><html><head><meta charset="utf-8"><title>Keys and shortcuts</title>
<style>body{margin:0;background:#0e1113;color:#dfe5ea;font:14px/1.6 system-ui}
.wrap{max-width:720px;margin:0 auto;padding:44px 28px}h1{font-size:26px;margin:0 0 18px}
table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #1e262b;padding:8px 6px}
kbd{background:#171d21;border:1px solid #263038;border-radius:5px;padding:1px 6px;font-size:12px}</style></head>
<body><div class="wrap"><h1>Keys and shortcuts</h1><table>
<tr><td><kbd>Ctrl</kbd>+<kbd>T</kbd></td><td>New tab</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>W</kbd></td><td>Close tab</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>L</kbd></td><td>Focus the address bar</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd></td><td>Assistant</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Tab</kbd></td><td>Next tab</td></tr>
</table><p>Keywords in the address bar: <code>meet</code>, <code>wa</code>, <code>teams</code>, <code>dc</code>.</p></div></body></html>`;

const shop = `<!doctype html><html><head><meta charset="utf-8"><title>Nightfall mechanical keyboard</title>
<style>body{margin:0;background:#101314;color:#e7ecef;font:14px/1.6 system-ui}
.wrap{max-width:820px;margin:0 auto;padding:44px 28px;display:flex;gap:28px}
.art{width:300px;height:220px;border-radius:14px;background:radial-gradient(120px 80px at 40% 30%,#2b3a33,#141a18 70%);border:1px solid #232d2a}
h1{font-size:24px;margin:0 0 6px}.price{color:#6fdcab;font-size:20px;margin:10px 0}
ul{margin:8px 0 0 18px;color:#a9b6b0}</style></head>
<body><div class="wrap"><div class="art"></div><div>
<h1>Nightfall 75% keyboard</h1><div class="price">EGP 3,450</div>
<p>Hot-swappable, gasket mount, brown switches, PBT caps with a soft green glow strip under the case.</p>
<ul><li>75% layout, arrow cluster</li><li>USB-C, 2.4GHz, Bluetooth</li><li>South-facing RGB</li></ul>
</div></div></body></html>`;

const adtest = `<!doctype html><html><head><meta charset="utf-8"><title>Ad blocking test page</title>
<style>body{margin:0;background:#0f1214;color:#e6e9ee;font:14px/1.6 system-ui}
.wrap{max-width:720px;margin:0 auto;padding:44px 28px}h1{font-size:24px;margin:0 0 10px}
.box{border:1px solid #232d2a;border-radius:12px;padding:14px;margin:12px 0;background:#131819}
.ok{color:#6fdcab}.bad{color:#e0a86c}</style></head>
<body><div class="wrap"><h1>Ad blocking test</h1>
<p>This page asks for four resources from hosts that are on the blocklist. Nothing here is a real ad network call from us; the requests are made so the shield counter has something to count.</p>
<div class="box" id="r1">doubleclick.net pixel: <span id="s1">pending</span></div>
<div class="box" id="r2">googlesyndication.com script: <span id="s2">pending</span></div>
<div class="box" id="r3">scorecardresearch.com pixel: <span id="s3">pending</span></div>
<div class="box" id="r4">taboola.com script: <span id="s4">pending</span></div>
<img src="https://doubleclick.net/pixel.gif?x=1" onerror="document.getElementById('s1').textContent='blocked';document.getElementById('s1').className='ok'" onload="document.getElementById('s1').textContent='loaded (not blocked)';document.getElementById('s1').className='bad'" style="display:none">
<script src="https://googlesyndication.com/pagead/js/adsbygoogle.js" onerror="document.getElementById('s2').textContent='blocked';document.getElementById('s2').className='ok'"></script>
<img src="https://scorecardresearch.com/p?c1=2&x=1" onerror="document.getElementById('s3').textContent='blocked';document.getElementById('s3').className='ok'" onload="document.getElementById('s3').textContent='loaded (not blocked)';document.getElementById('s3').className='bad'" style="display:none">
<script src="https://cdn.taboola.com/libtrc/loader.js" onerror="document.getElementById('s4').textContent='blocked';document.getElementById('s4').className='ok'"></script>
</div></body></html>`;


const newspaper = `<!doctype html><html><head><meta charset="utf-8"><title>The Nightly Ledger</title>
<style>
body{margin:0;background:#f6f4ef;color:#1a1a1a;font:15px/1.6 Georgia,serif}
.top{border-bottom:3px solid #1a1a1a;padding:14px 0;text-align:center}
.top h1{margin:0;font-size:30px;letter-spacing:2px}
.cols{display:flex;gap:26px;max-width:1080px;margin:0 auto;padding:22px}
main{flex:1;min-width:0}
aside{width:300px}
h2{font-size:22px;margin:0 0 8px}
p{margin:0 0 12px}
.ad{border:1px dashed #b9b2a4;background:#efece4;color:#6d6656;font:12px/1.4 system-ui;
    padding:10px;margin:0 0 16px;text-align:center}
.ad .lab{display:block;font-size:9px;letter-spacing:1px;text-transform:uppercase;color:#9a9282;margin-bottom:6px}
.slot-tall{height:250px;display:flex;flex-direction:column;justify-content:center}
.slot-wide{height:110px;display:flex;flex-direction:column;justify-content:center}
.slip{border:1px solid #d8d2c4;background:#fffdf8;padding:12px;font:12px/1.5 system-ui;color:#4a4a4a}
.slip b{color:#8a2b2b}
</style></head>
<body>
<div class="top"><h1>THE NIGHTLY LEDGER</h1></div>
<div class="cols">
  <main>
    <h2>City council approves the night bus plan</h2>
    <p>The council voted 7-4 on Tuesday to extend late bus service to four outer districts, ending a two-year argument about cost and coverage.</p>
    <div class="ad slot-wide" id="div-gpt-ad-1"><span class="lab">Advertisement</span>728x90 leaderboard</div>
    <p>The extension runs for eighteen months and will be reviewed with ridership data next spring. Two members who voted against said the money would be better spent on frequency on existing routes.</p>
    <ins class="adsbygoogle ad slot-tall" data-ad-client="ca-pub-0000000000000000"><span class="lab">Advertisement</span>300x250</ins>
    <p>Transit staff told the council that ridership on the pilot route had risen 31 percent since September, though the numbers cover only one corridor.</p>
    <div class="ad slot-wide adsbygoogle"><span class="lab">Advertisement</span>970x90 billboard</div>
    <p>Local businesses along the route have mixed views. The bakery on Ninth Street said late customers now stay longer, while the hardware store said the buses block its loading bay after ten.</p>
  </main>
  <aside>
    <div class="ad slot-tall" id="ad-slot-sidebar"><span class="lab">Advertisement</span>300x600 skyscraper</div>
    <div class="slip"><b>What still slips through:</b> this box is a paid placement with no ad-network markup, so the blocker leaves it alone. That is the honest limit of a hostname and selector list.</div>
    <div class="ad slot-tall" data-ad-slot="4421999"><span class="lab">Advertisement</span>300x250</div>
    <div class="ad slot-wide" id="taboola-below-article"><span class="lab">Sponsored</span>Taboola widget</div>
  </aside>
</div>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'POST' && url.endsWith('/chat/completions')) {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let userText = '';
      try {
        const parsed = JSON.parse(body);
        const last = parsed.messages.filter((m) => m.role === 'user').pop();
        userText = last ? last.content : '';
      } catch {}
      const reply =
        'Two lines: it is the 1.4 patch notes for Hollow Reach. The headline is the Umbra Spire, a five-floor night arena with no checkpoints, plus a stamina rework that removes sprint regeneration.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply } }] }));
      console.log('STUB MODEL CALL for:', JSON.stringify(userText.slice(0, 80)));
    });
    return;
  }
  const map = { '/article': article, '/docs': docs, '/shop': shop, '/adtest': adtest, '/newspaper': newspaper };
  if (map[url]) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(map[url]);
    return;
  }
  res.writeHead(404).end('not found');
});
await new Promise((r) => server.listen(STUB, '127.0.0.1', r));
console.log('stub on', STUB);

// settings for the run
const userData = path.join(process.env.HOME, '.config', 'Umbra');
fs.mkdirSync(userData, { recursive: true });
fs.writeFileSync(
  path.join(userData, 'settings.json'),
  JSON.stringify(
    {
      theme: 'ember',
      tabSide: 'left',
      collapsed: false,
      adblock: true,
      allowlist: [],
      assistant: { endpoint: 'http://127.0.0.1:8899/v1', model: 'gemini-2.5-flash-lite', apiKey: 'demo-key' },
    },
    null,
    2
  )
);

try { fs.unlinkSync('/tmp/.X95-lock'); } catch {}
try { fs.rmSync('/tmp/.X11-unix/X95', { force: true }); } catch {}
const xvfb = spawn('Xvfb', [DISPLAY, '-screen', '0', '1280x820x24'], { stdio: 'ignore' });
await sleep(1200);

const appLog = fs.createWriteStream('/tmp/umbra-run.log');
const app = spawn('npx', ['electron', '.', '--no-sandbox', '--demo', `--remote-debugging-port=${CDP}`], {
  cwd: ROOT,
  env: { ...process.env, DISPLAY, UMBRA_DEMO_AUDIO: '/tmp/tts-new_tab.f32', ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
app.stdout.pipe(appLog);
app.stderr.pipe(appLog);

const cleanup = () => {
  try { app.kill('SIGKILL'); } catch {}
  try { xvfb.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
};
process.on('exit', cleanup);

// wait for cdp
let targets = null;
for (let i = 0; i < 60; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
    const chrome = list.find((t) => t.type === 'page' && t.url.endsWith('/renderer/index.html'));
    if (chrome) { targets = list; break; }
  } catch {}
  await sleep(500);
}
if (!targets) {
  console.log('CDP never came up');
  console.log(fs.readFileSync('/tmp/umbra-run.log', 'utf8').slice(-2000));
  process.exit(1);
}

const chromeTarget = targets.find((t) => t.type === 'page' && t.url.endsWith('/renderer/index.html'));
const ws = new WebSocket(chromeTarget.webSocketDebuggerUrl);
let msgId = 0;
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
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { error: JSON.stringify(r.exceptionDetails).slice(0, 400) };
  return r.result && r.result.value;
};

// wait for the UI
for (let i = 0; i < 40; i++) {
  const ready = await evaluate('Boolean(window.__demo && window.__demo.ready && window.__demo.ready())');
  if (ready === true) break;
  await sleep(400);
}

const shoot = (name) => {
  const file = path.join(OUT, name + '.png');
  execFileSync('scrot', ['-o', file], { env: { ...process.env, DISPLAY } });
  const size = fs.statSync(file).size;
  console.log('shot', name, size, 'bytes');
  return file;
};

// 1. open the test pages
await evaluate(`window.umbra.navigate('http://127.0.0.1:8899/article')`);
await sleep(1800);
await evaluate(`window.umbra.tabNew('http://127.0.0.1:8899/docs')`);
await sleep(1200);
await evaluate(`window.umbra.tabNew('http://127.0.0.1:8899/shop')`);
await sleep(1200);
const tabs = await evaluate(`JSON.stringify(window.__demo.tabs())`);
console.log('tabs:', tabs);
// activate the article tab again
const list = JSON.parse(tabs);
const articleTab = list.find((t) => (t.url || '').includes('/article'));
if (articleTab) await evaluate(`window.umbra.tabActivate(${articleTab.id})`);
await sleep(1400);
shoot('01-tabs-left');

// 2. tabs on the right
await evaluate(`window.__demo.setSide('right')`);
await sleep(900);
shoot('02-tabs-right');
await evaluate(`window.__demo.setSide('left')`);
await sleep(700);

// 3. assistant
await evaluate(`window.__demo.openAssistant()`);
await sleep(500);
await evaluate(`window.__demo.ask('Summarise this page in two lines')`);
await sleep(1800);
shoot('03-assistant');

// 4. voice command, real on-device model
await evaluate(`window.__demo.voiceDemo()`);
await sleep(3000);
shoot('04-voice');

// 5. theme switch
await evaluate(`window.__demo.setTheme('jade')`);
await sleep(1600);
shoot('05-jade');

// 6. ad blocking on a page full of blocked hosts
await evaluate(`window.umbra.tabNew('http://127.0.0.1:8899/adtest')`);
await sleep(2600);
shoot('06-blocking');


// 8. cosmetic filtering, before and after
await evaluate(`window.umbra.tabNew('http://127.0.0.1:8899/newspaper')`);
await sleep(1500);
await evaluate(`window.umbra.setSettings({ adblock: false })`);
await sleep(400);
await evaluate(`window.umbra.reload()`);
await sleep(1800);
shoot('08-cosmetic-before');

await evaluate(`window.umbra.setSettings({ adblock: true })`);
await sleep(300);
await evaluate(`window.umbra.reload()`);
await sleep(2200);
shoot('09-cosmetic-after');

const counts = await evaluate(`(async () => { const s = await window.umbra.state(); const t = s.tabs.find(x => x.id === s.activeId); return JSON.stringify({ title: t.title, blocked: t.blocked, hidden: t.hidden }); })()`);
console.log('cosmetic counts:', counts);

// 9. allowlist this site, ads come back
await evaluate(`window.umbra.toggleAllow()`);
await sleep(400);
await evaluate(`window.umbra.reload()`);
await sleep(2000);
shoot('10-allowlisted');
const after = await evaluate(`(async () => { const s = await window.umbra.state(); const t = s.tabs.find(x => x.id === s.activeId); return JSON.stringify({ allowlist: s.allowlist, blocked: t.blocked, hidden: t.hidden }); })()`);
console.log('after allowlist:', after);

// 7. settings sheet
await evaluate(`window.__demo.openSettings()`);
await sleep(600);
shoot('07-settings');

const finalTabs = await evaluate(`JSON.stringify(window.__demo.tabs())`);
console.log('final tabs:', finalTabs);

const log = fs.readFileSync('/tmp/umbra-run.log', 'utf8');
const interesting = log.split('\n').filter((l) => !/dbus|DevTools listening|onnxruntime|CleanUnusedInitializers/.test(l)).slice(-20);
console.log('--- app log tail ---');
console.log(interesting.join('\n'));

cleanup();
process.exit(0);
