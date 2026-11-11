#!/usr/bin/env bash
# WebSight 전용 DB(hju-websight-db)를 매일 pg_dump(-Fc)로 받아 14일 보관한다. 앱은 멈추지 않는다.
#   cron: 50 3 * * * bash /opt/hju/hju-websight-monitor/deploy/backup-db.sh >> $HOME/hju-websight-backup.log 2>&1
# 복원: bash deploy/import-neon-dump.sh <이 백업 파일>  (FORCE=1 필요)
set -euo pipefail
NAME="${DB_CONTAINER:-hju-websight-db}"
OUT="${OUT_DIR:-/opt/hju/backups/websight}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$OUT" && chmod 700 "$OUT"
FILE="$OUT/websight-$(date +%Y%m%d-%H%M%S).dump"
docker exec "$NAME" pg_dump -Fc -n websight -U websight_owner -d websight > "$FILE"
find "$OUT" -name 'websight-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "[$(date '+%F %T')] backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
