#!/usr/bin/env bash
# Build and restart the production stack from this checkout on the VM.
# The settings live outside the repository, in ~/armoire/.env. The commit that is
# live is written to ~/armoire/status/version.txt, which the site serves.
set -euo pipefail

ENV_FILE="${ARMOIRE_ENV_FILE:-$HOME/armoire/.env}"
export ARMOIRE_STATUS_DIR="${ARMOIRE_DIR:-$HOME/armoire}/status"
cd "$(dirname "$0")/.."
mkdir -p "$ARMOIRE_STATUS_DIR"

docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file "$ENV_FILE" \
  up --build --detach --wait --remove-orphans
git rev-parse HEAD >"$ARMOIRE_STATUS_DIR/version.txt"
docker image prune --force
echo "Deployed"
