#!/usr/bin/env bash
# Remove DeskBuddy from this Raspberry Pi. Run it from the DeskBuddy folder:
#
#     ./uninstall.sh          (asks first)
#     ./uninstall.sh --yes    (no questions; the dashboard's Uninstall button uses this)
#
# It undoes what setup-pi.sh did and then deletes the DeskBuddy folder:
#   - stops DeskBuddy (the full-screen browser and its server)
#   - removes "start DeskBuddy when the Pi turns on"
#   - turns screen blanking back on
#   - removes the Apple TV pairing (~/.pyatv.conf)
#   - deletes this folder, including local-settings.json (your keys and passwords)
# Chromium, Python, Tailscale and your Chromium logins are left alone.
set -u
DIR=$(cd "$(dirname "$0")" && pwd)

# The script deletes its own folder, so it runs from a copy outside it.
if [ "${DESKBUDDY_UNINSTALL_COPY:-}" != 1 ]; then
  TMP=$(mktemp "${TMPDIR:-/tmp}/deskbuddy-uninstall.XXXXXX")
  cp "$0" "$TMP" && chmod +x "$TMP"
  DESKBUDDY_UNINSTALL_COPY=1 DESKBUDDY_DIR="$DIR" exec bash "$TMP" "$@"
fi
DIR=${DESKBUDDY_DIR:?}
trap 'rm -f "$0"' EXIT

ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }

# Safety: only ever delete a folder that really is DeskBuddy.
if [ ! -f "$DIR/server.py" ] || [ ! -f "$DIR/kiosk.sh" ] || [ ! -f "$DIR/index.html" ] \
   || [ "$DIR" = "/" ] || [ "$DIR" = "$HOME" ]; then
  echo "This doesn't look like the DeskBuddy folder ($DIR). Nothing was removed."
  exit 1
fi

if [ "${1:-}" != "--yes" ]; then
  echo "This removes DeskBuddy from this Pi:"
  echo "  - stops it and removes it from startup"
  echo "  - turns screen blanking back on"
  echo "  - removes the Apple TV pairing"
  echo "  - deletes $DIR (including your saved keys and passwords)"
  read -r -p "Type 'uninstall' to continue: " answer
  [ "$answer" = uninstall ] || { echo "Cancelled. Nothing was removed."; exit 0; }
fi

echo "Removing DeskBuddy…"

# 1. Stop it.
pkill -f -- "--kiosk .*127\.0\.0\.1:9090" 2>/dev/null
for pid in $(pgrep -f "server.py" 2>/dev/null); do
  [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$DIR" ] && kill "$pid" 2>/dev/null
done
ok "Stopped DeskBuddy."

# 2. Startup entries (only the lines that start DeskBuddy).
removed=0
for f in "$HOME/.config/labwc/autostart" "$HOME/.config/lxsession/LXDE-pi/autostart" "$HOME/.config/wayfire.ini"; do
  if [ -f "$f" ] && grep -qF "$DIR/kiosk.sh" "$f"; then
    # (grep -v "fails" when DeskBuddy's line was the only one; an empty file is still right.)
    { grep -vF "$DIR/kiosk.sh" "$f" || true; } > "$f.tmp" && cat "$f.tmp" > "$f"
    rm -f "$f.tmp"
    if grep -qF "$DIR/kiosk.sh" "$f"; then warn "Couldn't edit $f. Remove the line with kiosk.sh from it."
    else removed=1; fi
  fi
done
[ $removed = 1 ] && ok "Removed from startup." || ok "Wasn't set to start automatically."

# 3. Screen blanking back on (setup-pi.sh turned it off).
if command -v raspi-config >/dev/null; then
  if sudo -n raspi-config nonint do_blanking 0 2>/dev/null; then ok "Screen blanking turned back on."
  else warn "Couldn't turn screen blanking back on. Use: sudo raspi-config → Display Options → Screen Blanking → Yes"; fi
fi

# 4. Apple TV pairing.
if [ -f "$HOME/.pyatv.conf" ]; then
  rm -f "$HOME/.pyatv.conf" && ok "Removed the Apple TV pairing."
fi

# 5. The DeskBuddy folder.
cd "$HOME" || cd /
if rm -rf -- "$DIR"; then ok "Deleted $DIR."
else warn "Couldn't delete $DIR. Remove it with: rm -rf \"$DIR\""; fi

echo
echo "DeskBuddy is uninstalled. Restart the Pi to finish: sudo reboot"
echo "To get it back later:"
echo "  git clone -b claude/desktop-home-dashboard-3txbxr https://github.com/yakgabee/DeskBuddy ~/DeskBuddy"
echo "  cd ~/DeskBuddy && ./setup-pi.sh"
