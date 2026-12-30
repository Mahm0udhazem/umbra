#!/usr/bin/env bash
# Smoke test for the Linux package, meant to run on a headless machine.
#
# It takes the tarball that build.sh produced, unpacks it, installs it into a
# throwaway HOME, launches the installed `umbra` command under Xvfb, and checks
# what the first window actually is: our start page, our extension loaded, the
# vertical tab rail seeded, no Chromium welcome page. A screenshot is kept as
# the visual evidence, because a green tick is not proof.
#
#   bash chromium/linux/smoke.sh chromium/UmbraLinux/dist/Umbra-Linux-0.3.0-x64.tar.gz [/tmp/umbra-smoke]
#
# Exits non-zero if any check fails.
set -uo pipefail

TARBALL=${1:?usage: smoke.sh <tarball> [outdir]}
OUT=${2:-/tmp/umbra-smoke}
PORT=${PORT:-9222}
FAIL=0

rm -rf "$OUT"
mkdir -p "$OUT/unpack"
REPORT=$OUT/report.txt
: > "$REPORT"
log()  { printf '%s\n' "$*" | tee -a "$REPORT"; }
pass() { log "PASS  $*"; }
fail() { log "FAIL  $*"; FAIL=$((FAIL + 1)); }

log "UMBRA Linux smoke test $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
log ""

[ -f "$TARBALL" ] || { log "FAIL  no tarball at $TARBALL"; exit 1; }
log "tarball  $(basename "$TARBALL"), $(du -h "$TARBALL" | cut -f1), sha256 $(sha256sum "$TARBALL" | cut -d' ' -f1)"

tar -xzf "$TARBALL" -C "$OUT/unpack" || { log "FAIL  could not unpack $TARBALL"; exit 1; }
SRC=$(find "$OUT/unpack" -maxdepth 1 -mindepth 1 -type d | head -1)
log "unpacked $(du -sh "$SRC" | cut -f1) at $(basename "$SRC")"

export HOME=$OUT/home
unset XDG_DATA_HOME XDG_CONFIG_HOME
mkdir -p "$HOME"

log ""
log "== install"
if "$SRC/install.sh" >"$OUT/install.log" 2>&1; then
  pass "install.sh exits 0"
else
  fail "install.sh failed (see install.log)"
  tail -5 "$OUT/install.log" | tee -a "$REPORT"
fi
[ -x "$HOME/.local/bin/umbra" ] && pass "command installed: ~/.local/bin/umbra" || fail "no ~/.local/bin/umbra"
[ -f "$HOME/.local/share/applications/umbra.desktop" ] && pass "menu entry installed" || fail "no umbra.desktop"
if grep -qx "Exec=$HOME/.local/bin/umbra %U" "$HOME/.local/share/applications/umbra.desktop" 2>/dev/null; then
  pass "menu entry Exec points at the installed command"
else
  fail "menu entry Exec is wrong"
fi
grep -qx "Icon=umbra" "$HOME/.local/share/applications/umbra.desktop" 2>/dev/null &&
  pass "menu entry names the icon" || fail "menu entry Icon is wrong"
[ -f "$HOME/.local/share/icons/hicolor/256x256/apps/umbra.png" ] && pass "icon installed (256)" || fail "icon missing (256)"
[ -f "$HOME/.local/share/icons/hicolor/512x512/apps/umbra.png" ] && pass "icon installed (512)" || fail "icon missing (512)"
[ -f "$HOME/.local/opt/umbra/chrome" ] && pass "browser files under ~/.local/opt/umbra" || fail "no chrome binary under ~/.local/opt/umbra"

log ""
log "== launch under Xvfb"
cat > "$OUT/launch.sh" <<'LAUNCH'
#!/usr/bin/env bash
set -u
"$HOME/.local/bin/umbra" --remote-debugging-port="$PORT" >"$LOGF" 2>&1 &
CPID=$!
for _ in $(seq 1 90); do
  curl -fsS "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1 && break
  sleep 1
done
# Give the first tab time to finish, the extension's worker to register and the
# new-tab override to land.
sleep 8
curl -fsS "http://127.0.0.1:$PORT/json/list" > "$LISTF" 2>/dev/null
sleep 1
if command -v scrot >/dev/null 2>&1; then
  scrot -o "$SHOTF" 2>/dev/null
fi
if [ ! -s "$SHOTF" ] && command -v import >/dev/null 2>&1; then
  import -window root "$SHOTF" 2>/dev/null
fi
if [ ! -s "$SHOTF" ] && command -v xwd >/dev/null 2>&1; then
  xwd -root -silent 2>/dev/null | convert xwd:- "$SHOTF"
fi
sleep 1
kill "$CPID" 2>/dev/null
wait "$CPID" 2>/dev/null
exit 0
LAUNCH
chmod +x "$OUT/launch.sh"

LISTF=$OUT/targets.json SHOTF=$OUT/shot.png LOGF=$OUT/chrome.log
export LISTF SHOTF LOGF PORT
xvfb-run -a -s "-screen 0 1440x900x24" "$OUT/launch.sh"
log "browser log: $(grep -c . "$OUT/chrome.log" 2>/dev/null || echo 0) lines"
SANDBOX=$(grep -o 'Running with --no-sandbox' "$OUT/chrome.log" 2>/dev/null | head -1)
log "sandbox: ${SANDBOX:-namespace sandbox (no --no-sandbox needed)}"

log ""
log "== first window"
if [ -s "$LISTF" ]; then
  pass "the browser answered on the debugging port"
else
  fail "the browser never came up (no debugging endpoint, see chrome.log)"
  log ""
  log "---- last 40 lines of the browser log"
  tail -40 "$OUT/chrome.log" 2>/dev/null | tee -a "$REPORT"
  log ""
  log "RESULT: $FAIL failed"
  exit 1
fi

python3 - "$LISTF" <<'PY' | tee -a "$REPORT"
import json, sys
t = json.load(open(sys.argv[1]))
pages = [x for x in t if x.get('type') == 'page']
workers = [x for x in t if x.get('type') == 'service_worker']
print('      targets: %d page(s), %d service worker(s)' % (len(pages), len(workers)))
for p in pages:
    print('      page: %r  %s' % (p.get('title'), p.get('url')))
for w in workers:
    print('      worker: %s' % w.get('url'))
PY

first_title=$(jq -r '[.[] | select(.type=="page")][0].title // ""' "$LISTF" 2>/dev/null)
first_url=$(jq -r '[.[] | select(.type=="page")][0].url // ""' "$LISTF" 2>/dev/null)
if [ "$first_title" = "UMBRA" ]; then
  pass "the first window is the UMBRA start page (title \"UMBRA\")"
else
  fail "the first window is not our start page (title \"$first_title\", url $first_url)"
fi
case "$first_url" in
  chrome://newtab*|chrome-extension://*) pass "first tab is the new tab slot ($first_url)" ;;
  *) fail "first tab is not a new tab ($first_url)" ;;
esac
if jq -e '[.[] | select(.type=="page") | select((.title // "") | test("New Tab|Welcome|Get started|Set up"; "i"))] | length == 0' "$LISTF" >/dev/null 2>&1; then
  pass "no Chromium welcome page or stock new tab is open"
else
  fail "a Chromium welcome or stock new tab page is open"
fi
APP=$HOME/.local/opt/umbra
PREFS=$HOME/.local/share/umbra/profile/Default/Preferences

# The id of the unpacked extension at a given path, read from the profile, so the
# check names our own extension instead of whatever worker happens to be there.
# There are always three or four others (glic, contextual tasks, the PDF viewer).
ext_id() {
  python3 - "$PREFS" "$1" <<'PY' 2>/dev/null
import json, sys
try:
    p = json.load(open(sys.argv[1]))
except Exception:
    sys.exit(0)
for k, v in (p.get('extensions', {}).get('settings') or {}).items():
    if (v.get('path') or '') == sys.argv[2]:
        print(k)
        break
PY
}

OUR_EXT=$(ext_id "$APP/ext")
if [ -n "$OUR_EXT" ]; then
  pass "our extension is registered in the profile ($OUR_EXT)"
  if jq -e --arg id "$OUR_EXT" '[.[] | select(.type=="service_worker") | select((.url // "") | startswith("chrome-extension://" + $id + "/"))] | length > 0' "$LISTF" >/dev/null 2>&1; then
    pass "its service worker is running, so Chromium accepted it"
  else
    fail "our extension is registered but its service worker is not running"
  fi
else
  fail "our extension was not registered at $APP/ext (rejected or not loaded)"
fi

OUR_THEME=$(ext_id "$APP/ext-theme")
if [ -n "$OUR_THEME" ]; then
  pass "our frame theme is registered ($OUR_THEME)"
  if python3 -c "import json,sys;sys.exit(0 if (json.load(open(sys.argv[1])).get('extensions',{}).get('theme') or {}).get('id')==sys.argv[2] else 1)" "$PREFS" "$OUR_THEME" 2>/dev/null; then
    pass "the frame theme is the one Chromium applied"
  else
    fail "our theme is registered but Chromium is using another one"
  fi
else
  fail "our frame theme was not registered"
fi

log ""
log "== profile seed"
if [ -f "$HOME/.local/share/umbra/profile/Local State" ]; then
  pass "profile created at ~/.local/share/umbra/profile"
  grep -q '"first_run_finished":true' "$HOME/.local/share/umbra/profile/Local State" &&
    pass "first_run_finished is seeded, so Chromium's first-run flow is skipped" ||
    fail "first_run_finished is not in Local State"
else
  fail "no profile was created"
fi
if [ -f "$PREFS" ]; then
  v=$(python3 -c "import json,sys;print(json.load(open('$PREFS')).get('vertical_tabs',{}).get('enabled'))" 2>/dev/null)
  [ "$v" = "True" ] && pass "vertical tabs seeded (vertical_tabs.enabled=true)" || fail "vertical tabs not seeded (got $v)"
else
  fail "no Default/Preferences in the profile"
fi

log ""
log "== screenshot"
if [ -s "$OUT/shot.png" ]; then
  pass "screenshot captured, $(du -h "$OUT/shot.png" | cut -f1) ($(file -b "$OUT/shot.png" | cut -d, -f2 | tr -d ' '))"
else
  fail "no screenshot was captured"
fi

log ""
log "== uninstall"
if "$HOME/.local/bin/umbra-uninstall" >>"$OUT/install.log" 2>&1; then
  pass "umbra-uninstall exits 0"
else
  fail "umbra-uninstall failed"
fi
[ ! -e "$HOME/.local/opt/umbra" ] && pass "program directory removed" || fail "program directory still there"
[ ! -e "$HOME/.local/bin/umbra" ] && pass "command removed" || fail "command still there"
[ ! -e "$HOME/.local/share/applications/umbra.desktop" ] && pass "menu entry removed" || fail "menu entry still there"
[ -d "$HOME/.local/share/umbra/profile" ] && pass "profile kept, as the uninstaller promises" || fail "profile was deleted without --purge"

log ""
if [ "$FAIL" -eq 0 ]; then
  log "RESULT: all checks passed"
else
  log "RESULT: $FAIL check(s) failed"
fi
exit $((FAIL > 0))
