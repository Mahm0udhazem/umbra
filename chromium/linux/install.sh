#!/usr/bin/env bash
# UMBRA installer for Linux: puts the browser under ~/.local, creates a menu
# entry and a command, and keeps the profile outside the install directory so an
# upgrade never touches it.
#
#   ./install.sh                 install for the current user into ~/.local
#   ./install.sh --prefix DIR    install into DIR (DIR/bin, DIR/opt/umbra, ...)
#   ./install.sh --uninstall     remove it, keep the profile
#   ./install.sh --uninstall --purge   remove it and the profile
#
# No root, no package manager, no system directories.
set -euo pipefail

SRC=$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)
# An installed copy remembers where it went, so uninstall.sh finds it again even
# when it was installed with --prefix somewhere else.
PREFIX=${PREFIX:-}
if [ -z "$PREFIX" ] && [ -f "$SRC/.prefix" ]; then
  PREFIX=$(cat "$SRC/.prefix")
fi
PREFIX=${PREFIX:-$HOME/.local}
ACTION=install
PURGE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --prefix) PREFIX=${2:?--prefix needs a directory}; shift 2 ;;
    --prefix=*) PREFIX=${1#*=}; shift ;;
    --uninstall) ACTION=uninstall; shift ;;
    --purge) PURGE=1; shift ;;
    -h|--help) sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "install.sh: unknown option $1" >&2; exit 2 ;;
  esac
done

PREFIX=$(cd "$PREFIX" 2>/dev/null && pwd || (mkdir -p "$PREFIX" && cd "$PREFIX" && pwd))
APP=$PREFIX/opt/umbra
BIN=$PREFIX/bin
APPS=$PREFIX/share/applications
ICONS=$PREFIX/share/icons/hicolor
DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}
PROFILE=$DATA_HOME/umbra/profile

if [ "$ACTION" = uninstall ]; then
  rm -f "$BIN/umbra" "$BIN/umbra-uninstall" "$APPS/umbra.desktop"
  rm -f "$ICONS/256x256/apps/umbra.png" "$ICONS/512x512/apps/umbra.png"
  rm -rf "$APP"
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" 2>/dev/null || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$ICONS" 2>/dev/null || true
  echo "UMBRA removed from $PREFIX."
  if [ "$PURGE" = 1 ]; then
    rm -rf "$(dirname "$PROFILE")"
    echo "Profile deleted: $PROFILE"
  else
    echo "Profile kept: $PROFILE (delete it with --purge, or by hand)"
  fi
  exit 0
fi

if [ ! -x "$SRC/chrome" ]; then
  echo "install.sh: no Chromium next to this script. Run it from inside the unpacked tarball." >&2
  exit 1
fi

echo "Installing UMBRA into $PREFIX"
mkdir -p "$APP" "$BIN" "$APPS" "$ICONS/256x256/apps" "$ICONS/512x512/apps"

# Copy the payload. install.sh and uninstall.sh come along so the install can
# remove itself later even if the tarball is long gone.
for item in "$SRC"/*; do
  name=$(basename "$item")
  case "$name" in
    install.sh|uninstall.sh) continue ;;
  esac
  cp -a "$item" "$APP/$name"
done
cp -a "$SRC/install.sh" "$SRC/uninstall.sh" "$APP/"
printf '%s\n' "$PREFIX" > "$APP/.prefix"
chmod +x "$APP/umbra" "$APP/chrome" "$APP/install.sh" "$APP/uninstall.sh" 2>/dev/null || true

ln -sfn "$APP/umbra" "$BIN/umbra"
printf '#!/bin/sh\nexec "%s" --uninstall --prefix "%s" "$@"\n' "$APP/install.sh" "$PREFIX" > "$BIN/umbra-uninstall"
chmod +x "$BIN/umbra-uninstall"

[ -f "$APP/umbra-256.png" ] && cp "$APP/umbra-256.png" "$ICONS/256x256/apps/umbra.png"
[ -f "$APP/umbra-512.png" ] && cp "$APP/umbra-512.png" "$ICONS/512x512/apps/umbra.png"

cat > "$APPS/umbra.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Version=1.0
Name=UMBRA
GenericName=Web Browser
Comment=UMBRA - shadow browser
Exec=$BIN/umbra %U
TryExec=$BIN/umbra
Icon=umbra
Terminal=false
Categories=Network;WebBrowser;
MimeType=text/html;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;x-scheme-handler/about;
StartupNotify=true
StartupWMClass=UMBRA
DESKTOP
chmod 644 "$APPS/umbra.desktop"

command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" 2>/dev/null || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$ICONS" 2>/dev/null || true

cat <<DONE

UMBRA is installed.

  Start it:      $BIN/umbra
  Menu entry:    UMBRA (in the internet category)
  Profile:       $PROFILE
  Remove it:     $BIN/umbra-uninstall          (keeps the profile)
                 $BIN/umbra-uninstall --purge  (deletes it too)

If $BIN is not on your PATH, add it: export PATH="\$HOME/.local/bin:\$PATH"

Make it the default browser: xdg-settings set default-web-browser umbra.desktop
DONE
