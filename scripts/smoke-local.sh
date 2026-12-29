#!/bin/bash
set -u
cd /downloads/umbra
rm -f /tmp/.X93-lock
Xvfb :93 -screen 0 1280x820x24 >/tmp/xvfb93.log 2>&1 &
XPID=$!
sleep 1.5
rm -rf /tmp/smoke-out
DISPLAY=:93 ELECTRON_DISABLE_SECURITY_WARNINGS=1 UMBRA_SMOKE_OUT=/tmp/smoke-out \
  npx electron . --no-sandbox --smoke > /tmp/umbra-smoke.log 2>&1
CODE=$?
echo "exit code: $CODE"
echo "--- artifacts"
ls -l /tmp/smoke-out 2>/dev/null
echo "--- log"
grep -v -E 'dbus|DevTools listening|CleanUnusedInitializers|Fontconfig|GPU' /tmp/umbra-smoke.log | tail -40
kill $XPID 2>/dev/null
