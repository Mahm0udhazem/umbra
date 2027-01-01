# Handoff: UMBRA, state at 30 December 2026

Written so someone can pick this up cold. Everything below was tested unless it says otherwise.

## Where things live

- Repository: https://github.com/Mahm0udhazem/umbra (public, MIT, default branch `main`)
- Site: https://mahm0udhazem.is-a.dev/umbra/ (canonical; `https://mahm0udhazem.github.io/umbra/` 301-redirects to it)
- Releases: https://github.com/Mahm0udhazem/umbra/releases
  - `v0.3.0` - "UMBRA 0.3.0 preview - Chromium package", the current one: carries `Umbra-Setup-0.3.0.exe`, 328,015,396 bytes (313 MB), plus `SHA256SUMS.txt`. Built by CI on a Windows runner from the repository at tag `v0.3.0`. The site's download button points straight at this asset, so a click starts the file with no GitHub page in between.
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

- ~~Nothing has been run on Windows.~~ It has now: `.github/workflows/windows-installer-test.yml` builds the package, installs it silently on a `windows-latest` machine, launches the shipped launcher, screenshots the first window, installs an extension from the Chrome Web Store through the UI and writes the whole report to the run page and to the branch `ci/windows-smoke`. The run of 30 December 2026 is green end to end.
- **Chrome bookmark import is manual.** Chromium does not import on first run: a test with a real Chrome profile on the standard path and a fresh Chromium profile produced no bookmarks file. The importer exists in Settings, Import bookmarks and settings, and the site says so rather than promising a wizard.
- **Unsigned, and no auto-update service.** `chromium/Update-Umbra.ps1` checks, verifies and swaps files, but the user has to run it; it has never run on Windows.
- **The assistant needs the user's own key**, and it is off by default by design (`ext/options.html`): the switch and the key are two separate steps.
- **Electron build has no extensions and no sync**, and its speech model is English-only.
- **No Android build**, and it would not carry extensions: official Chromium Android builds exist (`Android/<rev>/chrome-android.zip` -> `ChromePublic.apk`) but Android Chromium has no extension system at all.
- **No compiled fork.** That is the only route to a browser that is his on every screen, including settings and the store.

## If you only do one thing

Run the Windows installer on a real Windows machine, install one extension from the store through it, and check the first window shows the UMBRA start page. Everything else in this repository is downstream of that one test passing.

## Where the Chromium package actually stands (30 December 2026)

The package people install is `ext/` + `ext-theme/` + `chromium/installer/`. `main.js`, `preload.js` and `renderer/` are the Electron build, which does not ship in the installer and has no extension support. Anything listed as Electron-only is therefore not in the product he installs.

| What he asked for | State in the Chromium package | Evidence |
| --- | --- | --- |
| Name, logo, per-theme logo | works | start page mark, tab favicon, taskbar icon from `chrome.dll`, window title |
| Start page | works | extension new-tab override, proven on a fresh profile on Windows |
| Seven colour presets | works | `shared/presets.json` -> `ext/presets.js` |
| Vertical tabs, either side | **works on the left** | The feature flag does nothing on this build, but the profile pref does: `vertical_tabs.enabled` is seeded in `profile-seed/Default/Preferences` and the installed build shows the tab strip on the left, proven with a screenshot on Windows. Right side is a pref we have not found |
| Opera GX glow and animation | **partly** | start page only: glow, idle float, hover lift. The frame gets flat colours from `ext-theme`, no glow, no animation |
| Pinned call buttons | **works** | tiles on the start page, buttons in the toolbar panel (Meet, WhatsApp, Teams, Discord), typed shortcuts in UMBRA's own search box, and one real omnibox keyword: `umbra wa <text>`, `umbra meet`, `umbra teams`, `umbra dc`, anything else searches. Chromium allows one omnibox keyword per extension, so the four are sub-commands of that one |
| Push-to-talk voice | **off, and it says so** | `ext/panel.js` keeps the browser's own `SpeechRecognition`, but the button is disabled and reads "Voice needs the on-device model", with the reason under it: this Chromium ships without the speech service the recogniser talks to. Measured on the installed build (run 53129048832): the API exists, a start attempt reaches `audio-capture` on a machine with no microphone, and nothing has ever transcribed. The next piece of work is a bundled model; sizes and speeds are in the voice section below |
| Assistant on his own Gemini key | works | `ext/panel.html` side panel, `gemini-2.5-flash-lite`, off by default, key and switch separate |
| Our own sync for bookmarks and settings | **built, never run** | private gist, classic token with the `gist` scope in `chrome.storage.local`, per-item last-writer-wins on a timestamp, a Sync now button and a push three seconds after a change, no polling. It carries the preset and the dark and blocking site lists only, never the assistant key. Exercising it needs a real token, so nothing about it is proven yet. Bookmarks are not synced: the extension has no bookmarks permission and that is deliberate for now |
| Import from his Chrome profile | **manual only** | Chromium does not import on first run; Settings > Import bookmarks and settings |
| Forced dark on sites with none | **works** | injected filter stylesheet from `ext/background.js` with a luminance probe so dark pages are left alone, media re-inverted, a per-site switch and a global one in the panel. Proven with a screenshot of a plain page |
| Ad and tracker blocking with per-site control | **works, proven** | own code, MIT-clean, no vendored uBO. The build regenerates `ext/rules/block.json` from the dated StevenBlack list (a bare JSON list of rules, because Chrome rejects the object form with "Rules file must contain a list") and writes `ext/rules/block-meta.json` with the source and date the panel shows. Proven on the installed build: ruleset umbra_block, 86 rules, 85232 domains, generated 2026-12-30; `securepubads.g.doubleclick.net` gives ERR_BLOCKED_BY_CLIENT, and after the per-site switch it loads (Google's 404 at that URL). The per-site allow is two dynamic rules, an allow for the navigation plus allowAllRequests for what loads inside it, because allowAllRequests alone leaves the navigation itself blocked. The per-site switch sits next to the dark switch in the panel |
| Chrome Web Store extensions | works | proven on Windows: uBlock Origin Lite installed through the store UI, listed in `chrome://extensions` |
| Installer, uninstaller, shortcuts, per-user install | works | silent install exits 0, 267+ files, HKCU entry, desktop and Start Menu shortcuts |

Two Chromium marks are gone from the first screen and should stay gone: the "Customize Chromium" pill (`--disable-features=NtpFooter`) and the "Restore pages? Chromium didn't shut down correctly" bubble (`--hide-crash-restore-bubble`). The third one, the "Press tab then enter to ask AI Mode" hint in the omnibox, is not removable without compiling: every plausible `--disable-features` name was measured and a whole-string patch of the shipped `.pak` found nothing, so the text is assembled at runtime from fragments. Do not re-try it blind; it needs a compiled fork.

## Sync: what the first run needs from him

Sync is in the extension but has never run, because it needs a token only he can make. The steps, in the order the options page asks for them:

1. On GitHub, Settings > Developer settings > Personal access tokens > Tokens (classic) > Generate new token (classic). Tick **only** the `gist` box. Pick an expiry he is comfortable with; when it expires, sync stops and the options page says the token was rejected.
2. Paste it into UMBRA settings, Sync, "GitHub token, gist scope". The page checks it with one call to the gists list before storing it and says which of these went wrong: the token was rejected, the token works but has no gist scope, or GitHub could not be reached. Nothing is stored unless the call passed.
3. Press "Create private gist". The gist id lands in the field next to it and the gist appears on his account as `umbra-sync.json`.
4. On any other machine, paste the same token and that gist id, then press "Sync now".

What he should know before he starts, in the same words the options page uses: the token sits in that browser profile only; the gist is a file on his GitHub account, so anyone with the token or the gist link can read it, and GitHub keeps its history; private means unlisted, not encrypted.

## Defects the Windows test caught that a build log would not

- Chrome refused the whole extension because the ruleset file was wrapped in an object instead of being a bare list. With the extension rejected, the start page never appeared and every later check was meaningless.
- The blocklist parser read the first field of each hosts line, which is `0.0.0.0`, so the shipped ruleset had no domains in it and the browser blocked nothing while looking healthy. The build now refuses to produce a package when the list comes out under 1000 hosts.
- The smoke test picked the first extension service worker it found and there are three on that profile, so it was calling into someone else's extension. It now resolves our own id from the newtab page first.
- A green job is not proof. Two of those checks were marked `continue-on-error`, crashed, and the job still went green. Read the report lines, not the tick.
- A probe inside the smoke script can fail the whole run: `chrome.commands` was undefined in the service-worker context once, the probe threw, and every later step was skipped. Probes are now guarded and the evidence for the shortcut comes from the start page, which prints the key it read.
- The first per-site allow test was unfair, not broken. `doubleclick.net` redirects into `marketingplatform.google.com`, which is itself on the list, so a permitted site could never show a loaded page. Allowing a site does not allow the domains it sends you to, which is per-host blocking working as intended.
- The Chrome Web Store install is still flaky on this build: sometimes the store page answers "Switch to Chrome to install extensions and themes" instead of the install button, and that run ends red on the verdict step while everything else passed.

## Voice: the honest state and what an on-device layer takes

What is measured on the installed build: `webkitSpeechRecognition` exists, the panel's button is enabled and says "Hold to talk", and starting it on the CI machine ends with the `audio-capture` error because there is no microphone there. That error says nothing about the speech service, so the open question is whether a wrapped Chromium can transcribe at all. It is built without Google's speech API key, so the likely answer is no, but "likely" is not a measurement and nothing here claims otherwise.

What an on-device layer needs, in the order it would be built:

1. A runtime that can run in an MV3 extension page: `onnxruntime-web` with `transformers.js`, or whisper.cpp compiled to WebAssembly. The extension page CSP has to allow `wasm-unsafe-eval`, which MV3 permits for extension pages.
2. A model. `whisper-tiny.en` quantised is roughly 40 MB, `base.en` roughly 75 MB. Downloading it on first use and caching it in the extension's own storage keeps the installer small; shipping it makes the installer bigger and offline from the first second.
3. A microphone path: `getUserMedia` from the extension page, an AudioWorklet that resamples to 16 kHz mono, and a push-to-talk that records between key down and key up.
4. Inference in a worker, so the panel stays responsive, then the transcript dropped into the assistant's input box.
5. An honest fallback while none of that exists: the button must not pretend. If the recogniser is missing or errors, the panel should say what failed rather than looking like it listened.

Electron build has a whisper model already (`main.js`), but it does not ship in the installer and cannot be reused in the extension as it stands.

## The site, as of 31 December 2026

`site/` is one English page, no language switch, no framework, one stylesheet and a small inline script. It says what the 0.3.0 build actually does and lists the gaps in the same breath (sync needs his token, voice does not transcribe, no frame glow animation, the AI Mode hint needs a compiled build, bookmarks by hand, unsigned). Every screenshot on it is a fresh capture from the current build, taken from the CI evidence branch `ci/windows-smoke` at `docs/test-run/`, and every one sits in the same 16:10 frame so the page reads evenly.

Motion: the mark breathes and glows, sections reveal on scroll through an IntersectionObserver, cards and screenshots lift and ease in, the preset swatches change the page accent with a transition, and `prefers-reduced-motion` turns all of it off. The reveal styles only apply when the `js` class is on `<html>`, so a browser without the script still shows everything.

Icons: `scripts/site-icons.py` reads `site/assets/logo.png` and writes `favicon.ico` (16/32/48), `icon-32.png`, `icon-180.png`, `icon-512.png` and `icon-512-maskable.png`, keying the black plate out by luminance so the mark sits on any tab colour. All of them serve 200 from the live site and the page links them.

One thing the host will not do: serve the web manifest. `site/assets/manifest.json` is committed and correct, but every `.json` and `.webmanifest` path on the site answers `301` to a trailing-slash `404`, while images, CSS and HTML beside it answer 200. A non-existent `.json` answers a plain 404, so the file is deployed and the host is refusing to hand it over. The link was removed rather than left broken. If it matters later, the options are a different host for that one file or serving it from a path the host passes through; do not spend long on it.

## Linux: in progress, documented in `chromium/linux/README.md`

The package itself is documented in `chromium/linux/README.md` (install, dependencies, the sandbox, what differs from Windows); that file is the current source for it. The plan it follows: same shape as Windows, different runner. A job on `ubuntu-latest` fetches Google's official Linux Chromium snapshot (`Linux_x64/<rev>/chrome-linux.zip`), prunes the test binaries, and assembles `chrome-linux` + `ext/` + `ext-theme/` + `profile-seed/`. The artifact is a `.tar.gz` with an `install.sh`, not an AppImage: AppImage means `appimagetool` and a wrapper around a 300 MB tree, and a tarball with a script is easier to read, patch and debug. `install.sh` puts the program in `~/.local/opt/umbra`, writes an `umbra` launcher into `~/.local/bin` and a `.desktop` entry, and the launcher carries the same flags as the Windows one, including the profile seed so the first window is the start page. The smoke test runs under `xvfb` with `--remote-debugging-port`, asserts the first tab is `chrome-extension://<id>/newtab.html` titled UMBRA, reads `vertical_tabs.enabled` out of the seeded profile, and screenshots the window so the rail is visible.

What does not carry over: no code signing, no installer or uninstaller in a package manager, the window icon comes from the `.desktop` file rather than the binary, and the AI Mode hint in the address bar stays, because that needs a compiled Chromium on Linux too.

## Panel state survives a restart, measured

The assistant switch, the dark switch and the blocking switch all read and write `chrome.storage.local`, and the smoke test now proves it rather than asserting it: it sets the assistant on, both per-site lists to `persist-check.example` and the preset to `jade`, kills Chromium, relaunches it with the same profile, and reads the values back out of the extension. Run 53129048832 printed:

`PERSIST {"assistantEnabled":true,"blockOff":["persist-check.example"],"darkOff":["persist-check.example"],"preset":"jade"}`

That run also came back with the blocker still blocking and allowing, the store extension installed, and the ruleset dated the day of the build.
