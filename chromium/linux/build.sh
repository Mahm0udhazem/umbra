#!/usr/bin/env bash
# Builds the Linux UMBRA package from the official Chromium snapshot.
#
# Same shape as the Windows job in build-chromium.yml: fetch Google's published
# Chromium for Linux, verify it against the md5 Google returns in the
# x-goog-hash header, prune what a browser does not need, lay our extension,
# theme, profile seed and launcher around it, generate the blocker ruleset from
# the committed hosts list, and tar the whole thing up.
#
# Output: chromium/UmbraLinux/dist/Umbra-Linux-<version>-x64.tar.gz
set -euo pipefail

ROOT=$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)
VERSION=${VERSION:-0.3.0}
OUT=${OUT:-$ROOT/chromium/UmbraLinux/package}
DIST=${DIST:-$ROOT/chromium/UmbraLinux/dist}
WORK=${WORK:-$(mktemp -d)}
TARBALL=$DIST/Umbra-Linux-$VERSION-x64.tar.gz
BASE_URL=https://storage.googleapis.com/chromium-browser-snapshots/Linux_x64

say() { printf '%s\n' "$*"; }

mkdir -p "$WORK" "$DIST"

say "== 1/8 resolve the Chromium revision"
REV=$(curl -fsSL --retry 3 "$BASE_URL/LAST_CHANGE" | tr -d '[:space:]')
[ -n "$REV" ] || { echo "could not read LAST_CHANGE" >&2; exit 1; }
URL=$BASE_URL/$REV/chrome-linux.zip
say "revision $REV"

say "== 2/8 download and verify it against Google's own md5"
PUBLISHED=$(curl -fsSI --retry 3 "$URL" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-goog-hash"{print $2}' | grep '^md5=' | head -1 | cut -d= -f2-)
[ -n "$PUBLISHED" ] || { echo "no md5 in the x-goog-hash header" >&2; exit 1; }
curl -fsSL --retry 3 -o "$WORK/chrome-linux.zip" "$URL"
ACTUAL=$(openssl md5 -binary "$WORK/chrome-linux.zip" | base64)
if [ "$ACTUAL" != "$PUBLISHED" ]; then
  echo "checksum mismatch: published $PUBLISHED, downloaded $ACTUAL" >&2
  exit 1
fi
say "md5 $PUBLISHED ok, $(du -h "$WORK/chrome-linux.zip" | cut -f1)"

say "== 3/8 unpack and prune"
unzip -q "$WORK/chrome-linux.zip" -d "$WORK/stage"
CHROME_DIR=$WORK/stage/chrome-linux
# Test binaries and directories a browser does not need. interactive_ui_tests
# is not in the Linux zip, but the drop list is kept identical to Windows so
# the two packages stay the same shape.
for f in interactive_ui_tests setup.exe chrome_wer.dll; do rm -f "$CHROME_DIR/$f"; done
rm -rf "$CHROME_DIR/MEIPreload" "$CHROME_DIR/IwaKeyDistribution"
# 456 locale files ship in the snapshot, ~121 MB of them. Keep the ones this
# browser can actually be used in: English, and Arabic because that is what the
# person this is for reads. Anything else falls back to en-US.
mkdir -p "$WORK/locales"
for l in en-US en-GB ar; do
  for ext in pak pak.info; do
    [ -f "$CHROME_DIR/locales/$l.$ext" ] && cp "$CHROME_DIR/locales/$l.$ext" "$WORK/locales/"
  done
done
rm -rf "$CHROME_DIR/locales"
mv "$WORK/locales" "$CHROME_DIR/locales"
say "locales kept: $(ls "$CHROME_DIR/locales" | tr '\n' ' ')"

say "== 4/8 stage the package"
rm -rf "$OUT"
mkdir -p "$DIST"
mkdir -p "$OUT"
cp -a "$CHROME_DIR/." "$OUT/"
chmod +x "$OUT/chrome" "$OUT/chrome-wrapper" "$OUT/chrome_crashpad_handler" 2>/dev/null || true
cp -a "$ROOT/ext" "$OUT/ext"
cp -a "$ROOT/ext-theme" "$OUT/ext-theme"
cp -a "$ROOT/chromium/linux/umbra" "$OUT/umbra"
cp -a "$ROOT/chromium/linux/install.sh" "$OUT/install.sh"
cp -a "$ROOT/chromium/linux/uninstall.sh" "$OUT/uninstall.sh"
cp -a "$ROOT/chromium/linux/README.md" "$OUT/README-linux.md"
cp -a "$ROOT/assets/icon.png" "$OUT/umbra-256.png"
cp -a "$ROOT/assets/icon-512.png" "$OUT/umbra-512.png"
chmod +x "$OUT/umbra" "$OUT/install.sh" "$OUT/uninstall.sh"

say "== 5/8 generate the blocker ruleset"
# Same rules the Windows job builds, from the same dated upstream list: the
# build refreshes it, the committed copy is the fallback, and the shipped
# ruleset is a bare JSON list because Chrome rejects the object form with
# "Rules file must contain a list".
BLOCK_SOURCE=https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts
if curl -fsSL --retry 2 --max-time 90 -o "$WORK/blocklist.txt" "$BLOCK_SOURCE" && [ "$(wc -c < "$WORK/blocklist.txt")" -gt 10000 ]; then
  say "blocker source refreshed: $(wc -c < "$WORK/blocklist.txt") bytes"
  cp "$WORK/blocklist.txt" "$ROOT/data/blocklist.txt" 2>/dev/null || true
else
  say "blocker source unavailable, using the committed list"
  cp "$ROOT/data/blocklist.txt" "$WORK/blocklist.txt"
fi
mkdir -p "$OUT/ext/rules"
python3 - "$WORK/blocklist.txt" "$OUT/ext/rules" "$BLOCK_SOURCE" <<'PY'
import json, re, sys, datetime, pathlib
src, outdir, source = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3]
skip = {'localhost', 'localhost.localdomain', 'local', 'broadcasthost',
        'ip6-allnodes', 'ip6-allrouters', 'ip6-localhost', 'ip6-loopback'}
hosts = set()
for line in open(src, encoding='utf-8', errors='ignore'):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    parts = line.split()
    if len(parts) < 2:
        continue
    # A hosts line is "<ip> <name>", so the name is the last field. Reading the
    # first field yields "0.0.0.0" for every line and ships an empty blocker
    # that looks healthy, which is a defect the Windows test caught once.
    name = parts[-1].lower()
    if name in skip or not re.match(r'^[a-z0-9._-]+\.[a-z0-9-]+$', name):
        continue
    hosts.add(name)
hosts = sorted(hosts)
if len(hosts) < 1000:
    raise SystemExit('the blocklist came out with %d hosts, refusing to ship an empty blocker' % len(hosts))
types = ['main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
         'xmlhttprequest', 'ping', 'media', 'websocket', 'other']
rules = []
for i in range(0, len(hosts), 1000):
    rules.append({'id': len(rules) + 1, 'priority': 1, 'action': {'type': 'block'},
                  'condition': {'requestDomains': hosts[i:i + 1000], 'resourceTypes': types}})
(outdir / 'block.json').write_text(json.dumps(rules, separators=(',', ':')), encoding='utf-8')
meta = {'source': source, 'date': datetime.datetime.utcnow().strftime('%Y-%m-%d'),
        'hosts': len(hosts), 'rules': len(rules)}
(outdir / 'block-meta.json').write_text(json.dumps(meta, separators=(',', ':')), encoding='utf-8')
print('blocker hosts=%d rules=%d date=%s' % (len(hosts), len(rules), meta['date']))
PY
cp "$ROOT/data/cosmetic.txt" "$OUT/ext/rules/cosmetic.txt"

say "== 6/8 profile seed"
# A profile that has never run makes Chromium show its own welcome page, and
# --no-first-run does not stop it. The launcher copies this in before the first
# launch, so that page never appears. Same seed as the Windows package.
mkdir -p "$OUT/profile-seed/Default"
printf '%s' '{"first_run_finished":true}' > "$OUT/profile-seed/Local State"
printf '%s' '{"browser":{"has_seen_welcome_page":true},"profile":{"exit_type":"Normal","exited_cleanly":true},"vertical_tabs":{"enabled":true}}' > "$OUT/profile-seed/Default/Preferences"

say "== 7/8 blank the AI Mode hint where it is a resource string"
# Same goal as the Windows job's pak patch: the omnibox placeholder on a new tab
# reads "Press tab then enter to ask AI Mode", which is Chromium's own text and
# cannot be reached with a --disable-features switch. On Linux the resource is
# stored as UTF-8 and parameterised ("... to ask $1"), so both encodings and both
# spellings are handled. Replacement is same-length, so every offset inside the
# data pack stays valid.
python3 - "$OUT" <<'PY'
import glob, sys
needles = ['Press tab then enter to ask $1', 'Press tab then enter to ask AI Mode']
total = 0
for pak in glob.glob(sys.argv[1] + '/**/*.pak', recursive=True):
    data = open(pak, 'rb').read()
    changed = False
    for needle in needles:
        for enc in ('utf-8', 'utf-16-le'):
            raw = needle.encode(enc)
            hits = data.count(raw)
            if not hits:
                continue
            data = data.replace(raw, (' ' * len(needle)).encode(enc))
            total += hits
            changed = True
            print('pak patched %s %s occurrences=%d' % (pak.rsplit('/', 1)[-1], enc, hits))
    if changed:
        open(pak, 'wb').write(data)
if total == 0:
    print('the AI Mode hint was not found in any shipped pak on this build; nothing to patch')
PY

CHROMIUM_VERSION=$("$OUT/chrome" --version 2>/dev/null | tr -d '\n')
printf 'rev=%s\nchromium=%s\nbuilt=%s\n' "$REV" "$CHROMIUM_VERSION" "$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)" > "$OUT/version.txt"
say "$CHROMIUM_VERSION"

say "== 8/8 package"
STAGE=$WORK/umbra-$VERSION
mkdir -p "$STAGE"
cp -a "$OUT" "$STAGE/umbra-$VERSION"
tar -C "$STAGE" --owner=0 --group=0 --numeric-owner -czf "$TARBALL" "umbra-$VERSION"
( cd "$DIST" && sha256sum "$(basename "$TARBALL")" > SHA256SUMS.txt )
say "tarball $(basename "$TARBALL") $(du -h "$TARBALL" | cut -f1)"
say "sha256 $(cut -d' ' -f1 "$DIST/SHA256SUMS.txt")"
say "done"
