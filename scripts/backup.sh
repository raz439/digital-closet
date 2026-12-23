#!/usr/bin/env bash
# Nightly backup on the VM: a full copy of the database and a snapshot of the
# photos, one folder per night in ~/armoire/backups, keeping the newest nights.
# Photos never change once saved, so a photo already in the previous night's
# snapshot is hard-linked instead of copied and takes no extra space.
set -euo pipefail

BACKUP_DIR="${ARMOIRE_BACKUP_DIR:-$HOME/armoire/backups}"
MEDIA_VOLUME="${ARMOIRE_MEDIA_VOLUME:-digital-closet_media_data}"
KEEP_NIGHTS=2
DB_CONTAINER=digital-closet-db-1
HELPER_IMAGE=digital-closet-backend:local

night="$(date +%F)"
mkdir -p "$BACKUP_DIR"
cd "$BACKUP_DIR"
rm -rf ./*.partial "$night"
previous="$(ls -1d 20??-??-?? 2>/dev/null | tail -1 || true)"
mkdir -p "$night.partial/photos"

docker exec "$DB_CONTAINER" \
  sh -c 'pg_dump --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --format=custom' \
  > "$night.partial/database.dump"

docker run --rm --user "$(id -u):$(id -g)" --entrypoint sh \
  -v "$MEDIA_VOLUME:/media:ro" -v "$BACKUP_DIR:/backups" \
  -e NEW="/backups/$night.partial/photos" -e PREVIOUS="/backups/$previous/photos" \
  "$HELPER_IMAGE" -c '
    cd /media
    find . -type f | while IFS= read -r photo; do
      mkdir -p "$NEW/$(dirname "$photo")"
      if [ -f "$PREVIOUS/$photo" ]; then ln "$PREVIOUS/$photo" "$NEW/$photo"
      else cp "$photo" "$NEW/$photo"; fi
    done'

mv "$night.partial" "$night"
ls -1d 20??-??-?? | head -n "-$KEEP_NIGHTS" | xargs -r rm -rf
echo "Backed up $night: database $(du -sh "$night/database.dump" | cut -f1), photos $(find "$night/photos" -type f | wc -l)"
