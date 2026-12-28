#!/usr/bin/env bash
# Runs on the VM every minute from cron: deploys main when it has a new commit.
# The VM only reads from GitHub, so nothing on GitHub can run commands here.
# "auto-deploy.sh now" deploys even without a new commit, e.g. after changing .env.
set -euo pipefail

ARMOIRE_DIR="${ARMOIRE_DIR:-$HOME/armoire}"
VERSION_FILE="$ARMOIRE_DIR/status/version.txt"
FAILED_FILE="$ARMOIRE_DIR/deploy-failed"
RETRY_MINUTES=15

# The checkout below throws away local changes, so never run it on a laptop.
if [ ! -f "$ARMOIRE_DIR/.env" ]; then
  echo "$ARMOIRE_DIR/.env not found: this script is only for the VM" >&2
  exit 1
fi
cd "$(dirname "$0")/.."

# One deploy at a time: cron skips this minute, a manual run waits its turn.
exec 9>"$ARMOIRE_DIR/deploy.lock"
if [ "${1:-}" = now ]; then flock 9; else flock --nonblock 9 || exit 0; fi

git fetch --quiet origin main
commit="$(git rev-parse FETCH_HEAD)"
if [ "${1:-}" != now ]; then
  [ "$commit" != "$(cat "$VERSION_FILE" 2>/dev/null)" ] || exit 0
  # A commit that just failed waits before the next try; a newer one doesn't.
  if [ "$commit" = "$(cat "$FAILED_FILE" 2>/dev/null)" ] &&
    [ -n "$(find "$FAILED_FILE" -mmin "-$RETRY_MINUTES")" ]; then
    exit 0
  fi
fi

echo "$(date '+%F %T') Deploying $(git log -1 --format='%h %s' "$commit")"
git checkout --quiet --force --detach "$commit"
# 9>&- keeps the lock out of the deploy's own processes.
if timeout 20m bash scripts/deploy.sh 9>&-; then
  rm -f "$FAILED_FILE"
  echo "$(date '+%F %T') Deployed $commit"
else
  echo "$commit" >"$FAILED_FILE"
  echo "$(date '+%F %T') FAILED $commit: trying again in $RETRY_MINUTES minutes" >&2
  exit 1
fi
