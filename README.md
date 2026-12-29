# UMBRA — shadow browser

العربية: [README.ar.md](README.ar.md)

A shadow-dark browser built on Electron. Vertical tabs on either side, a theme with an active-tab glow, pinned call buttons, a push-to-talk voice layer that runs on device, an assistant on your own Gemini key, and hostname-level ad and tracker blocking.

This is v1. It runs, it installs nothing, and it is honest about what it does not do yet (see the end).

## Run it from source

```
npm install
npm run fetch:model    # 42 MB whisper tiny model, English
npm start
```

`npm install` pulls Electron (about 280 MB in node_modules) and the on-device speech runtime.

## Build the Windows app

```
npm install
npm run fetch:model
node scripts/build-win.mjs
```

That downloads the Windows Electron runtime, copies the app into `resources/app`, replaces the icon and version block in the exe with the Umbra ones, and leaves a portable folder at `umbra-win/Umbra-win32-x64/`. Zip that folder and you have the build. Nothing to install, no admin rights: `Umbra.exe` runs in place.

CI does the same thing on a tag, see `.github/workflows/build-windows.yml`.

## What is in the box

| Part | File | Notes |
| --- | --- | --- |
| Window, tabs, layout | `main.js` | Each tab is a `WebContentsView`; the chrome UI measures the page area and tells the main process where to put it |
| Bridge | `preload.js` | Only the calls the UI needs |
| UI | `renderer/` | Titlebar, toolbar, vertical tab strip, assistant panel, settings, new tab page |
| Blocking | `data/blocklist.txt` | 85,520 hostnames from StevenBlack's hosts list, matched on the host and its parent domains |
| Voice | `models/whisper-tiny-en/` | whisper tiny (English), 42 MB, run through transformers.js on CPU in the main process |
| Icons | `assets/` | The U mark, three theme variants, the Windows .ico |

## Features and where they live

- **Vertical tabs, either side.** Sidebar in `renderer/chrome.js`; the side switch is in the footer of the strip. Collapse it with the arrow in the strip header.
- **Glow.** The active tab pulses a green halo (`@keyframes glowPulse` in `chrome.css`), and the pulse stops if the system asks for reduced motion.
- **Themes.** Ember (brown and green), Ash, Jade. The in-app mark swaps with the theme, and so does the new tab page, which is reloaded with the theme in its query string.
- **Call buttons.** Meet, WhatsApp, Teams, Discord, pinned in the toolbar; clicking one focuses an existing tab on that host or opens a new one.
- **Address bar keywords.** Type `meet` and press Enter for Meet, `meet abc-defg-hij` for a room, and the same for `wa`, `teams`, `dc`. Everything else becomes a search.
- **Ad and tracker blocking.** Two layers: `session.webRequest.onBeforeRequest` against 85,520 blocklisted hostnames, and 42 cosmetic selectors in `data/cosmetic.txt` injected as a user stylesheet so blocked slots collapse instead of leaving blank boxes. The shield shows "blocked·hidden" and clicking it allowlists the site, which removes both layers there.
- **Assistant.** Side panel, reads the visible text of the current tab, talks to any OpenAI-compatible endpoint. Default is Gemini's compatible endpoint with your own key.
- **Voice.** Hold the mic button, speak, release. The recording is transcribed on the machine by whisper tiny, then matched against commands: new tab, close tab, next/previous tab, open meet/whatsapp/teams/discord, search for ..., go to ..., scroll up/down. Anything else drops into the assistant box.

## Honest limits in v1

- No sync. Bookmarks and settings live in the profile folder on that machine.
- No Chrome Web Store **in the Electron build**. Electron has no extension system; the Chromium package exists for that.
- Blocking is hostname plus a curated selector list. It is not EasyList: no procedural rules, no scriptlet injection, no per-frame selectors, and a paid placement with no ad-network markup is left alone. Ads served from the same host as the page, or injected inside a shadow root, also survive.
- Voice understands English only (whisper tiny.en), and the tiny model mishears short words; the transcript is always shown so you can see what it heard.
- The assistant needs your own API key and sends the page text to that endpoint.
- No auto-update, and the exe is unsigned, so Windows shows a SmartScreen warning on first run.


## Tests

- `node scripts/shoot.mjs` runs the app under Xvfb on Linux and captures the main states.
- `Umbra.exe --smoke` runs on Windows: window, tab, a blocked request, and the speech model, writing `report.json` plus two PNGs.

## Website

`site/` is the static site for GitHub Pages: static HTML and CSS, no build step, English only. Pages publishes it from `site/` through `.github/workflows/pages.yml`.

## Licence

MIT, see LICENSE.

## The Chromium package

`chromium/` builds a second, separate product from the same repository: the official Chromium build for Windows x64, wrapped with UMBRA's start page, presets, call buttons and assistant.

- `scripts/build-chromium.mjs` fetches `chrome-win.zip` from Google's snapshot storage, verifies it against the md5 Google publishes in the response headers, prunes the test binaries that ship in the snapshot, and stages the package.
- `scripts/brand-exe.mjs` sets the icon and the version metadata inside `chrome.exe`. The upstream build is unsigned, so nothing is invalidated; the icon and the product name become UMBRA.
- `ext/` is the extension: MV3, no build step, the start page, the seven presets, the call buttons and the assistant with its off switch.
- `chromium/Update-Umbra.ps1` is the updater: it asks for the newest snapshot, verifies it, swaps the program files and leaves the profile alone.
- `installer/umbra.nsi` is the NSIS installer, and `installer/launcher.nsi` builds the small `UMBRA.exe` launcher that starts Chromium with our extension and our profile directory.
- `.github/workflows/build-chromium.yml` does all of it on a Windows runner and attaches the results to a release.

The Chromium binaries themselves are upstream, unsigned, and are included in our signed installer as upstream files. Everything else in the package is built from this repository.

## Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

- **Authors / committers:** [Mahmoud Hazem (@Mahm0udhazem)](https://github.com/Mahm0udhazem) - the repository owner, trusted to modify the source without additional review.
- **Reviewers:** [Mahmoud Hazem (@Mahm0udhazem)](https://github.com/Mahm0udhazem) - every pull request from anyone else is reviewed by the maintainer before merge.
- **Approvers:** [Mahmoud Hazem (@Mahm0udhazem)](https://github.com/Mahm0udhazem) - every signing request for a release is approved manually by the maintainer.

All team members use multi-factor authentication for GitHub and for SignPath.

**Privacy policy.** This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. Concretely: the browser sends nothing to us, there is no telemetry and no account. Two features talk to the network and only when you ask them to - the assistant, which is off until you switch it on and send your own API key, and the updater, which asks Google's Chromium snapshot storage for a new build when you run it. Extension installs and page loads go to the sites you choose, as in any browser.
