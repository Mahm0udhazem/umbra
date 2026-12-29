// Assembles a portable Windows x64 build: Electron runtime + the Umbra app,
// with the icon and version info patched into the exe.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as ResEdit from 'resedit';

const ROOT = '/downloads/umbra';
const OUT = '/downloads/umbra-win';
const APP = path.join(OUT, 'Umbra-win32-x64');
const ELECTRON_VERSION = '45.8.2';
const ZIP_URL = `https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/electron-v${ELECTRON_VERSION}-win32-x64.zip`;
const CACHE = '/tmp/electron-win.zip';

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });

if (!fs.existsSync(CACHE)) {
  console.log('downloading electron for windows...');
  sh('curl', ['-L', '--max-time', '600', '-o', CACHE, ZIP_URL]);
}
console.log('electron zip', (fs.statSync(CACHE).size / 1e6).toFixed(1), 'MB');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(APP, { recursive: true });
sh('unzip', ['-q', CACHE, '-d', APP]);

// trim the runtime we do not need
for (const loc of fs.readdirSync(path.join(APP, 'locales'))) {
  if (!/^en-US\.pak$/.test(loc)) fs.rmSync(path.join(APP, 'locales', loc), { force: true });
}
fs.rmSync(path.join(APP, 'resources', 'default_app.asar'), { force: true });

// rename the binary
fs.renameSync(path.join(APP, 'electron.exe'), path.join(APP, 'Umbra.exe'));

// app payload
const APP_RES = path.join(APP, 'resources', 'app');
fs.mkdirSync(APP_RES, { recursive: true });
for (const item of ['main.js', 'preload.js', 'renderer', 'assets', 'data', 'models']) {
  fs.cpSync(path.join(ROOT, item), path.join(APP_RES, item), { recursive: true });
}
fs.writeFileSync(
  path.join(APP_RES, 'package.json'),
  JSON.stringify(
    {
      name: 'umbra',
      productName: 'Umbra',
      version: '0.1.0',
      description: 'Umbra - shadow browser',
      main: 'main.js',
      author: 'Mahmoud Hazem',
      license: 'MIT',
    },
    null,
    2
  )
);

// runtime deps only
const NM_SRC = path.join(ROOT, 'node_modules');
const NM_DST = path.join(APP_RES, 'node_modules');
fs.mkdirSync(NM_DST, { recursive: true });
const KEEP = ['@xenova', 'onnxruntime-node', 'onnxruntime-web', 'protobufjs', 'sharp', 'bare-fs', 'bare-events', 'bare-buffer', 'bare-path', 'bare-os', 'bare-url', 'bare-stream', 'bare-module', 'streamx', 'tar-fs', 'b4a', 'color', 'color-convert', 'color-string', 'color-name', 'is-arrayish', 'simple-swizzle', 'detect-libc', 'semver', 'node-addon-api', 'prebuild-install', 'github-from-package', 'expand-template', 'deep-extend', 'ini', 'minimist', 'mkdirp-classic', 'napi-build-utils', 'tunnel-agent', 'safe-buffer', 'base64-js', 'ieee754', 'buffer', 'events', 'util', 'string_decoder', 'readable-stream', 'abort-controller', 'event-target-shim', 'long', 'undici'];
const skip = new Set(['electron', 'resedit', '@electron-internal', '@types', '.bin', 'electron-builder']);
for (const name of fs.readdirSync(NM_SRC)) {
  if (skip.has(name)) continue;
  const src = path.join(NM_SRC, name);
  if (!fs.statSync(src).isDirectory()) continue;
  if (name.startsWith('@') && !KEEP.includes(name)) {
    // scoped: keep only @xenova, @huggingface
    if (name !== '@huggingface') continue;
  }
  fs.cpSync(src, path.join(NM_DST, name), { recursive: true });
}

// drop non-Windows native binaries
const nativeRoot = path.join(NM_DST, 'onnxruntime-node', 'bin', 'napi-v3');
for (const plat of fs.readdirSync(nativeRoot)) {
  if (plat !== 'win32') fs.rmSync(path.join(nativeRoot, plat), { recursive: true, force: true });
}

// the web wasm backend is never used in the main process; the node binding does the work
const orwDist = path.join(NM_DST, 'onnxruntime-web', 'dist');
if (fs.existsSync(orwDist)) {
  for (const f of fs.readdirSync(orwDist)) {
    if (f.endsWith('.wasm') || f.endsWith('.map')) fs.rmSync(path.join(orwDist, f), { force: true });
  }
}

// sharp ships per-platform binaries; image pipelines are not part of this build
fs.rmSync(path.join(NM_DST, 'sharp'), { recursive: true, force: true });
fs.mkdirSync(path.join(NM_DST, 'sharp'), { recursive: true });
fs.writeFileSync(
  path.join(NM_DST, 'sharp', 'package.json'),
  JSON.stringify({ name: 'sharp', version: '0.0.0', main: 'index.js' }, null, 2)
);
fs.writeFileSync(
  path.join(NM_DST, 'sharp', 'index.js'),
  "function sharp(){ throw new Error('image pipelines are not bundled in this build'); }\nsharp.default = sharp;\nsharp.cache = () => {};\nsharp.concurrency = () => 1;\nmodule.exports = sharp;\n"
);

// patch icon + version info
const exePath = path.join(APP, 'Umbra.exe');
const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);

const icoFile = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(ROOT, 'assets', 'icon.ico')));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  1,
  1033,
  icoFile.icons.map((i) => i.data)
);

const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const vi = viList[0] || ResEdit.Resource.VersionInfo.createEmpty();
vi.setFileVersion(0, 1, 0, 0);
vi.setProductVersion(0, 1, 0, 0);
vi.removeAllStringValues({ lang: 1033, codepage: 1200 });
vi.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    ProductName: 'Umbra',
    FileDescription: 'Umbra - shadow browser',
    CompanyName: 'Mahmoud Hazem',
    LegalCopyright: 'MIT licensed. Built on Electron.',
    OriginalFilename: 'Umbra.exe',
    InternalName: 'Umbra',
  }
);
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));

const size = (p) => {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.size;
  return fs.readdirSync(p).reduce((n, f) => n + size(path.join(p, f)), 0);
};
console.log('app folder', (size(APP) / 1e6).toFixed(1), 'MB');

// read back what we patched into the exe
const check = ResEdit.NtExecutableResource.from(ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true }));
const vinfo = ResEdit.Resource.VersionInfo.fromEntries(check.entries)[0];
const langs = vinfo ? vinfo.getAllLanguagesForStringValues() : [];
const strings = langs.length ? vinfo.getStringValues(langs[0]) : {};
const iconGroups = ResEdit.Resource.IconGroupEntry.fromEntries(check.entries);
console.log('exe product name:', strings.ProductName, '| description:', strings.FileDescription);
console.log('exe icon groups:', iconGroups.length, '| icons in group:', iconGroups[0] ? iconGroups[0].icons.length : 0);
console.log('done');
