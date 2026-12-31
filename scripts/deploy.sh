#!/usr/bin/env bash
# Build and restart the production stack from this checkout on the VM.
# The settings live outside the repository, in ~/armoire/.env. The commit that is
# live is written to ~/armoire/status/version.txt, which the site serves.
set -euo pipefail

ENV_FILE="${ARMOIRE_ENV_FILE:-$HOME/armoire/.env}"
export ARMOIRE_STATUS_DIR="${ARMOIRE_DIR:-$HOME/armoire}/status"
cd "$(dirname "$0")/.."
mkdir -p "$ARMOIRE_STATUS_DIR"

compose() {
  docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file "$ENV_FILE" "$@"
}

compose build
# The workers first finish the photos they are on, for up to 15 minutes, while the old
# site stays up. New photos wait in the queue for the new workers.
compose stop --timeout 900 worker
compose up --detach --wait --remove-orphans
git rev-parse HEAD >"$ARMOIRE_STATUS_DIR/version.txt"
docker image prune --force
echo "Deployed"
