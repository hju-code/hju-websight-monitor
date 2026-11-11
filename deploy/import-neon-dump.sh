#!/usr/bin/env bash
# Neon 에서 받은 WebSight 백업을 34번 서버 전용 DB(hju-websight-db)에 넣는다.
#   사용: bash deploy/import-neon-dump.sh <백업파일>   (.dump/.backup = pg_dump -Fc, .sql/.sql.gz = 일반 SQL)
# - websight 스키마만 넣는다. Neon 의 소유자·권한 정보는 버리고 websight_owner 소유로 만든다.
# - 이미 계정·업무 데이터가 있으면 덮어쓰지 않고 멈춘다(FORCE=1 이면 websight 스키마를 지우고 다시 넣는다).
# - 앱(PM2 hju-websight-monitor)은 넣는 동안 멈춰 둔다.
set -euo pipefail

FILE="${1:?사용법: import-neon-dump.sh <백업파일>}"
NAME="${DB_CONTAINER:-hju-websight-db}"
[ -f "$FILE" ] || { echo "파일 없음: $FILE"; exit 1; }
[ -s "$FILE" ] || { echo "백업 파일이 비어 있습니다(0바이트): $FILE — pg_dump 가 실패했습니다. 아무것도 지우지 않고 멈춥니다."; exit 1; }
psql_owner() { docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U websight_owner -d websight "$@"; }

# 지우기 전에 백업 파일이 읽히는지 먼저 확인한다
case "$FILE" in
  *.sql.gz) gzip -t "$FILE" || { echo "gzip 파일이 손상됐습니다. 멈춥니다."; exit 1; } ;;
  *.sql)    : ;;
  *)        docker exec -i "$NAME" pg_restore -l < "$FILE" > /dev/null || { echo "pg_restore 로 읽을 수 없는 파일입니다. 아무것도 지우지 않고 멈춥니다."; exit 1; } ;;
esac

existing="$(psql_owner -tAc "SELECT coalesce((SELECT count(*) FROM websight.accounts),0) + coalesce((SELECT count(*) FROM websight.app_state),0)" 2>/dev/null || echo 0)"
if [ "${existing:-0}" != "0" ]; then
  if [ "${FORCE:-0}" != "1" ]; then
    echo "websight 스키마에 이미 데이터가 있습니다(계정+상태 $existing 행). 덮어쓰려면 FORCE=1 로 다시 실행하세요."; exit 1
  fi
  echo "FORCE=1: 기존 websight 스키마를 지우고 다시 넣습니다."
fi
psql_owner -c "DROP SCHEMA IF EXISTS websight CASCADE"

case "$FILE" in
  *.sql.gz) gunzip -c "$FILE" | sed -E '/^(ALTER .* OWNER TO|GRANT |REVOKE )/d' | psql_owner ;;
  *.sql)    sed -E '/^(ALTER .* OWNER TO|GRANT |REVOKE )/d' "$FILE" | psql_owner ;;
  *)
    # pg_restore -n 은 스키마 자체(CREATE SCHEMA)를 빼고 복원한다. 덤프(pg_dump -n websight)에 스키마 생성이
    # 들어 있으므로 -n 없이 복원해 스키마부터 만든다.
    docker exec -i "$NAME" pg_restore --no-owner --no-acl --exit-on-error -U websight_owner -d websight < "$FILE" ;;
esac

psql_owner <<'SQL'
CREATE SCHEMA IF NOT EXISTS websight;
GRANT USAGE ON SCHEMA websight TO websight_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA websight TO websight_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA websight TO websight_app;
SQL

echo "== 옮긴 건수 =="
psql_owner -c "
SELECT 'accounts' AS 표, count(*) FROM websight.accounts UNION ALL
SELECT 'keywords', count(*) FROM websight.keywords UNION ALL
SELECT 'runs', count(*) FROM websight.runs UNION ALL
SELECT 'rank_snapshots', count(*) FROM websight.rank_snapshots UNION ALL
SELECT 'rank_daily', count(*) FROM websight.rank_daily UNION ALL
SELECT 'app_state', count(*) FROM websight.app_state;"
echo "이전 전에 Neon 에서 같은 쿼리로 센 숫자와 비교하세요."
