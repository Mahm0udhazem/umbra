#!/bin/bash
set -u
cd /downloads/umbra
rm -f /tmp/.X94-lock
Xvfb :94 -screen 0 1280x820x24 >/tmp/xvfb94.log 2>&1 &
XPID=$!
sleep 1.5
DISPLAY=:94 ELECTRON_DISABLE_SECURITY_WARNINGS=1 npx electron . --no-sandbox >/tmp/umbra-normal.log 2>&1 &
EPID=$!
sleep 12
DISPLAY=:94 scrot -o /tmp/umbra-normal.png
echo "--- shot"; ls -l /tmp/umbra-normal.png
echo "--- log"
grep -v -E 'dbus|DevTools listening|onnxruntime|CleanUnusedInitializers|GPU|Fontconfig' /tmp/umbra-normal.log | tail -15
kill $EPID 2>/dev/null
sleep 1
kill $XPID 2>/dev/null
echo done
