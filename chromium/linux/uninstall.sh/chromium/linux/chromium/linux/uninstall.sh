#!/usr/bin/env bash
# Removes UMBRA. Thin wrapper around install.sh --uninstall, which lives next to
# the installed copy too, so this works from the tarball or from ~/.local/opt/umbra.
#
#   ./uninstall.sh            remove the program and the menu entry, keep the profile
#   ./uninstall.sh --purge    remove the profile too
set -euo pipefail
HERE=$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)
exec "$HERE/install.sh" --uninstall "$@"
