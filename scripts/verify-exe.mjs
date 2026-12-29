// Read back what build-win.mjs patched into the exe.
import fs from 'node:fs';
import * as ResEdit from 'resedit';

const exePath = '/downloads/umbra-win/Umbra-win32-x64/Umbra.exe';
const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
const langs = vi.getAllLanguagesForStringValues();
const strings = vi.getStringValues(langs[0]);
const iconGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
console.log('product:', strings.ProductName, '| description:', strings.FileDescription, '| company:', strings.CompanyName);
console.log('icon groups:', iconGroups.length, 'icons:', iconGroups[0] ? iconGroups[0].icons.length : 0);
console.log('exe size MB:', (fs.statSync(exePath).size / 1e6).toFixed(1));
