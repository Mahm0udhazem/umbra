// Replaces the icon group and the version strings inside chrome.exe, in place.
// The official Chromium build is unsigned, so this does not break a signature.
import fs from 'node:fs';
import * as ResEdit from 'resedit';

const exePath = process.argv[2];
const icoPath = process.argv[3];
const ver = process.argv[4] || '0.1.0';
if (!exePath || !icoPath) {
  console.error('usage: brand-exe.mjs <chrome.exe> <icon.ico> [version]');
  process.exit(1);
}

const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
// Replace every icon group in the executable, not just group 1/1033: the window
// and taskbar icon does not always come from the group an installer would use,
// and a half-branded exe still shows Chromium's logo on the taskbar.
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
for (const g of groups) {
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    g.id,
    g.lang,
    ico.icons.map((i) => i.data),
  );
}
console.log('icon groups replaced:', groups.map((g) => g.id + '/' + g.lang).join(', ') || 'none');

const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const parts = ver.split('.').map(Number);
const v = { major: parts[0] || 0, minor: parts[1] || 0, patch: parts[2] || 0, build: 0 };
vi.setFileVersion(v.major, v.minor, v.patch, 0, 1033);
vi.setProductVersion(v.major, v.minor, v.patch, 0, 1033);
vi.setStringValues({ lang: 1033, codepage: 1200 }, {
  ProductName: 'UMBRA',
  FileDescription: 'UMBRA browser',
  CompanyName: 'Mahmoud Hazem',
  LegalCopyright: 'MIT',
  OriginalFilename: 'chrome.exe',
  InternalName: 'umbra',
  ProductVersion: ver,
  FileVersion: ver,
});
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log('branded', exePath, 'as UMBRA', ver);
