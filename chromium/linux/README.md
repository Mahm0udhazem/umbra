# UMBRA on Linux

This is the Linux package: official Chromium from Google's snapshot storage,
wrapped with UMBRA's extension (start page, assistant, call buttons, blocker,
dark mode), UMBRA's frame theme, a profile seed and a launcher. Same layout as
the Windows package in `chromium/installer/`.

## Install

Unpack and run the installer. No root, nothing outside your home directory.

```bash
tar -xzf Umbra-Linux-0.3.0-x64.tar.gz
cd umbra-0.3.0
./install.sh
```

That puts the browser in `~/.local/opt/umbra`, the command `umbra` in
`~/.local/bin`, a menu entry in `~/.local/share/applications/umbra.desktop` and
the icons in `~/.local/share/icons`. Then start it with `umbra`, or from the menu.

Other options:

```bash
./install.sh --prefix /some/where     # install elsewhere
./uninstall.sh                        # remove the program, keep the profile
./uninstall.sh --purge                # remove the profile too
```

The profile lives in `~/.local/share/umbra/profile` and is never inside the
install directory, so removing or upgrading the program leaves your bookmarks,
history and settings alone.

## What it needs

Any 64-bit desktop Linux from the last few years. Chromium needs these shared
libraries, which a normal desktop already has:

- Debian/Ubuntu: `libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2
  libgbm1 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2
  libpango-1.0-0 libcairo2 libasound2`
- Fedora: `nss atk at-spi2-atk cups-libs libdrm mesa-libgbm libxkbcommon
  libXcomposite libXdamage libXfixes libXrandr pango cairo alsa-lib`

If one is missing, Chromium says which one when it starts.

## The sandbox, in plain words

Chromium sandboxes itself with a helper that has to be owned by root with the
setuid bit, which a per-user install cannot set up. Without it Chromium uses its
namespace sandbox, which needs unprivileged user namespaces. Ubuntu 23.10 and
later block those for programs with no AppArmor profile, so on those systems the
launcher starts the browser with `--no-sandbox` and prints one line saying so.
That trades a layer of security for the browser starting at all.

Two ways to get the sandbox back:

- Install to a system directory as root, then `chown root:root` and
  `chmod 4755` the `chrome_sandbox` file inside it.
- Or let Chromium keep the namespace sandbox: add an AppArmor profile that
  allows `userns` for the bundled binary.

## What is ours and what is Chromium

Ours: the start page and its mark, the seven colour presets, the toolbar panel,
the assistant on your own Gemini key, the call tiles, the `umbra` omnibox
keyword, forced dark, the ad and tracker blocker with a per-site switch, the
launcher, the profile seed, the menu entry and the uninstaller.

Chromium's: everything under `chrome://`, the About page, the window title
outside the page, and two pills that cannot be removed without compiling a fork
(the "Customize Chromium" chip is disabled with a flag; the AI Mode hint in the
omnibox is blanked at the resource level when the string is present in the
build).

Vertical tabs come from the profile seed (`vertical_tabs.enabled`), the same
pref the Windows package seeds.

## Not the same as the Windows package

- **No code signing.** Linux has no Authenticode. Nothing here is signed, and a
  tarball is not a package a distribution trusts.
- **No desktop shortcuts beyond the menu entry.** No Start Menu, no taskbar pin;
  pin the running window in your desktop's dock if you want one.
- **No auto-update.** Re-run `build.sh`'s output or download a newer tarball and
  install over the top; the profile is kept.
- **`master_preferences` is Windows-only.** Chromium on Linux ignores it, so the
  DuckDuckGo default from the Windows package is not applied here. The start
  page's search box is UMBRA's own.
- **Only English and Arabic locales ship**, to keep the download smaller. Any
  other system language falls back to English.

## Build it yourself

```bash
VERSION=0.3.0 bash chromium/linux/build.sh
# -> chromium/UmbraLinux/dist/Umbra-Linux-0.3.0-x64.tar.gz
```

`.github/workflows/build-linux.yml` does exactly this on an `ubuntu-latest`
runner, then smoke-tests the tarball under Xvfb.
