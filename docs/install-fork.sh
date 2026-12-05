#!/usr/bin/env bash
# Swaps /Applications/Orca.app for the fork's local build and keeps the official app beside it.
# Run it yourself with Orca closed. It never touches the profile: the fork build shares the
# official appId and userData, so bots, chats, items, automations and settings carry over.
#
#   docs/install-fork.sh [path/to/Orca.app]     install (default: this checkout's dist/mac-<arch>/Orca.app)
#   docs/install-fork.sh --rollback             put the official app back as /Applications/Orca.app
set -euo pipefail

APPS="${ORCA_APPS_DIR:-/Applications}"
LIVE="$APPS/Orca.app"
OFFICIAL="$APPS/Orca - official.app"
PREVIOUS_FORK="$APPS/Orca - fork previous.app"
STAGED="$APPS/.Orca-fork-installing.app"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

plist() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Contents/Info.plist" 2>/dev/null || true; }
die() { echo "install-fork: $*" >&2; exit 1; }

if pgrep -xq Orca || pgrep -fq "$APPS/Orca.*\.app/Contents/MacOS/"; then
  die "quit Orca (and Orca - official) first; nothing was changed"
fi

if [[ "${1:-}" == "--rollback" ]]; then
  [[ -d "$OFFICIAL" ]] || die "no '$OFFICIAL' to restore"
  rm -rf "$STAGED"
  moved=""
  if [[ -d "$LIVE" ]]; then
    rm -rf "$PREVIOUS_FORK"
    mv "$LIVE" "$PREVIOUS_FORK" || die "could not move '$LIVE' aside; nothing was restored"
    moved=" The app that was installed is now '$PREVIOUS_FORK'."
  fi
  mv "$OFFICIAL" "$LIVE" || die "could not move '$OFFICIAL' back; run '$0 --rollback' again"
  echo "Restored the official Orca $(plist "$LIVE" CFBundleShortVersionString).$moved"
  exit 0
fi

ARCH_DIR=mac-arm64
[[ "$(uname -m)" == "arm64" ]] || ARCH_DIR=mac
FORK="${1:-$REPO_ROOT/dist/$ARCH_DIR/Orca.app}"
[[ -d "$FORK" ]] || die "no fork build at '$FORK'; run pnpm build:mac first"
[[ -d "$LIVE" ]] || die "no '$LIVE' to replace; if an install was interrupted, run '$0 --rollback' first"

FORK_ID="$(plist "$FORK" CFBundleIdentifier)"
LIVE_ID="$(plist "$LIVE" CFBundleIdentifier)"
FORK_VERSION="$(plist "$FORK" CFBundleShortVersionString)"
LIVE_VERSION="$(plist "$LIVE" CFBundleShortVersionString)"
# A different appId would open an empty profile instead of today's data.
[[ -n "$FORK_ID" && "$FORK_ID" == "$LIVE_ID" ]] || die "bundle id differs (fork '$FORK_ID', installed '$LIVE_ID')"
[[ "$FORK_VERSION" == *-local.* ]] || die "'$FORK' is not a local fork build (version $FORK_VERSION)"

# Copy first, so a failed or interrupted copy leaves the installed apps untouched.
rm -rf "$STAGED"
ditto "$FORK" "$STAGED" || { rm -rf "$STAGED"; die "copying the fork build failed; nothing was changed"; }
[[ "$(plist "$STAGED" CFBundleShortVersionString)" == "$FORK_VERSION" ]] || { rm -rf "$STAGED"; die "the copied build does not read back; nothing was changed"; }

if [[ "$LIVE_VERSION" == *-local.* ]]; then
  # Already on the fork: replace that build, keep the official backup as it is.
  [[ -d "$OFFICIAL" ]] || { rm -rf "$STAGED"; die "'$LIVE' is a fork build but '$OFFICIAL' is missing; refusing to lose the way back"; }
  rm -rf "$PREVIOUS_FORK"
  mv "$LIVE" "$PREVIOUS_FORK"
else
  [[ ! -e "$OFFICIAL" ]] || { rm -rf "$STAGED"; die "'$OFFICIAL' already exists; move it away or use --rollback first"; }
  mv "$LIVE" "$OFFICIAL"
fi

mv "$STAGED" "$LIVE" || die "could not move the fork build into place; run '$0 --rollback' to restore the official app"
echo "Installed the fork Orca $FORK_VERSION as '$LIVE'."
echo "The official Orca $(plist "$OFFICIAL" CFBundleShortVersionString) stays at '$OFFICIAL'. Undo with: $0 --rollback"
