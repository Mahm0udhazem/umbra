# Handoff: UMBRA, state at 30 December 2026

Written so someone can pick this up cold. Everything below was tested unless it says otherwise.

## Where things live

- Repository: https://github.com/Mahm0udhazem/umbra (public, MIT, default branch `main`)
- Site: https://mahm0udhazem.is-a.dev/umbra/ (canonical; `https://mahm0udhazem.github.io/umbra/` 301-redirects to it)
- Releases: https://github.com/Mahm0udhazem/umbra/releases
  - `v0.2.0` - "UMBRA 0.2.0 preview - Chromium package": carries `Umbra-Setup-0.1.0.exe`, 327,496,499 bytes, SHA-256 `4be3e9a9dc2e9dc6cd0593b5db5dd3629e510a9b17f8474ac146176225842233`. Chromium 162.0.8247.0 (revision 1783515) wrapped with our extension, theme and installer.
  - `v0.1.0` - the Electron build: `Umbra-0.1.0-win-x64.zip`, 194 MB, SHA-256 `8ad9ed9c56a339ac59732b19f56aa5e7a605ebd0a3dc2f619e6e6ab8dc5bfd7f`.
- Issue #1 records the open product gaps in the user's words.

Two builds, one brand:
1. **Electron build** - our own chrome (side tabs, shield, local whisper voice, assistant, presets). No extension support, by design of Electron.
2. **Chromium package** - official Google Chromium binaries wrapped. Store extensions work. This is the one to keep building on until there is a compiled fork.

## The CI that matters

`.github/workflows/build-chromium.yml` (name: "Chromium package"). On a `windows-latest` runner it:
1. reads `Win_x64/LAST_CHANGE` from Google's snapshot storage,
2. downloads `chrome-win.zip` and verifies it against the md5 Google publishes in the `x-goog-hash` response header,
3. prunes the test binaries the snapshot ships (`interactive_ui_tests.exe` alone is 400 MB),
4. `npm ci`, then `scripts/brand-exe.mjs` sets the icon and version block inside `chrome.exe`,
5. stages the package at `chromium/Umbra` (Chromium files + `ext/` + `master_preferences` + `Update-Umbra.ps1` + `version.txt`),
6. installs NSIS and builds `chromium/installer/launcher.nsi` (the 130 KB `UMBRA.exe`) and `chromium/installer/umbra.nsi` (the installer),
7. writes `SHA256SUMS.txt`, uploads the artifact, and on a `v*` tag attaches both to the release.

Run 52520251371 is green end to end and is the proof that the installer is produced from the repository on a Windows runner - which is exactly what SignPath verifies per release.

`.github/workflows/pages.yml` publishes `site/` to Pages. `.github/workflows/build-windows.yml` is the older Electron smoke test.

## SignPath application state

- Policy text lives in two places and both are live: `README.md` ("## Code signing policy") and `site/index.html` (`<section id="signing">`). The same paragraph is appended to the v0.2.0 release notes, because their rules require it on the download page as well.
- The wording they check for is present: "Free code signing provided by SignPath.io, certificate by SignPath Foundation", the three roles (authors/committers, reviewers, approvers - all Mahmoud, linked to his GitHub account), MFA stated, and the privacy paragraph.
- The request spreadsheet is filled and saved outside the repo at `/downloads/OSSRequestForm-UMBRA-filled.xlsx`, based on their `OSSRequestForm-v4.xlsx`. Filled: name "UMBRA browser", handle "umbra-browser", type Program, MIT, repository, homepage, download URL, tagline, one-paragraph description, reputation, build system GitHub Actions.
- Metadata is set on every binary: `chrome.exe` (icon + product name + version via `scripts/brand-exe.mjs`), `UMBRA.exe` (VI keys in `chromium/installer/launcher.nsi`), the installer (`VIProductVersion` and version keys in `chromium/installer/umbra.nsi`).

**Still missing, and only the user can supply it:**
1. His full legal name, as it goes into the SignPath account.
2. The email address to register.
3. His typed acceptance of their terms - the form wants exactly `I hereby accept the terms of use`, and it is his statement, not ours.
4. Multi-factor authentication on his GitHub account and on the SignPath account they create.
5. The submission itself, from his account on their apply page.

Risk to state honestly before applying: their published conditions say they cannot sign binaries built from source nobody knows and that they require verifiable reputation for programs. UMBRA is days old with no downloads, press or Wikipedia entry, and the reputation field says so. Refusal on this attempt is a real possibility regardless of how well the checklist is met. A certificate also does not remove SmartScreen at once: reputation builds from download volume and time.

## What still says Chromium, and why

Two surfaces cannot be removed without compiling a fork:

1. **The AI Mode hint inside the omnibox** ("Press tab then enter to ask AI Mode"). It appears only on `chrome://newtab`. Landing the browser on our own extension page instead is not possible: Chromium blocks command-line navigation to a `chrome-extension://` URL with `ERR_BLOCKED_BY_CLIENT`. Disabling `AiMode`, `ShowAiModeActionOnNtp`, `ShowAiModeActionOnNonNtp`, `NtpRealboxDynamicAiModeButton` and `NewTabPageAiMode` through `--disable-features` changed nothing.
2. **The "Customize Chromium" chip** at the bottom right. Disabling `CustomizeChrome`, `CustomizeChromeSidePanel`, `ShowCustomizeChromeSidePanel`, `CustomizeChromeJourney`, `CustomizeChromeWallpaperSearchButton` and `SidePanelCustomizeChrome` changed nothing, it appears on ordinary pages too, and no pref in the profile controls it.

The rest of the list, for completeness: `chrome://settings/help` (the About page), `chrome://version`, the window title on the taskbar and in alt-tab, `chrome://extensions` and every other `chrome://` page, the right-click "About Chromium" item, crash and error pages, and the Chrome Web Store itself.

Everything else is ours: start page, presets, assistant, call buttons, shortcuts, installer, icons, file properties.

## Theme and logo system

- One source of truth: `shared/presets.json` holds all seven presets (ember, ash, jade, minecraft, valorant, rocketleague, chess) with accent, second colour, background, panel, line, glow, art and ring values.
- `scripts/presets.py` generates from it: `renderer/presets.css` (Electron chrome variables), `renderer/presets.js`, `ext/presets.js` (the extension) and `assets/logo-<preset>.png` (the same silhouette recoloured per preset).
- The start page mark is now a transparent inline SVG stroked path with a preset gradient, a glow, a slow idle float and a hover lift (`ext/newtab.html`, `renderer/newtab.html`). It is not an image with a box behind it any more.
- Chromium frame colours come from the theme extension in `ext-theme/manifest.json` (Ember palette).

## What does not work yet

- **Nothing has been run on Windows.** The installer, the package and the launcher were built on Linux (NSIS 3.08 from Debian packages) and on the Windows runner, and inspected, but never executed. The first real Windows run is the one that counts.
- **Chrome bookmark import is manual.** Chromium does not import on first run: a test with a real Chrome profile on the standard path and a fresh Chromium profile produced no bookmarks file. The importer exists in Settings, Import bookmarks and settings, and the site says so rather than promising a wizard.
- **Unsigned, and no auto-update service.** `chromium/Update-Umbra.ps1` checks, verifies and swaps files, but the user has to run it; it has never run on Windows.
- **The assistant needs the user's own key**, and it is off by default by design (`ext/options.html`): the switch and the key are two separate steps.
- **Electron build has no extensions and no sync**, and its speech model is English-only.
- **No Android build**, and it would not carry extensions: official Chromium Android builds exist (`Android/<rev>/chrome-android.zip` -> `ChromePublic.apk`) but Android Chromium has no extension system at all.
- **No compiled fork.** That is the only route to a browser that is his on every screen, including settings and the store.

## If you only do one thing

Run the Windows installer on a real Windows machine, install one extension from the store through it, and check the first window shows the UMBRA start page. Everything else in this repository is downstream of that one test passing.
