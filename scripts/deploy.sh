#!/usr/bin/env bash
# Build and restart the production stack from this checkout on the VM.
# The settings live outside the repository, in ~/armoire/.env.
set -euo pipefail

ENV_FILE="${ARMOIRE_ENV_FILE:-$HOME/armoire/.env}"
cd "$(dirname "$0")/.."

docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file "$ENV_FILE" \
  up --build --detach --wait --remove-orphans
docker image prune --force
echo "Deployed"
