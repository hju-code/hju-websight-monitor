#!/usr/bin/env bash
# 34번 서버에 WebSight 전용 PostgreSQL 컨테이너를 만든다(다른 앱의 DB 컨테이너는 건드리지 않는다).
#   - 이름 hju-websight-db, 127.0.0.1:5433 에만 열림(외부 노출 없음), 데이터는 Docker 볼륨 hju-websight-pg
#   - 소유자 계정 websight_owner(마이그레이션·복원용), 앱 계정 websight_app(읽기·쓰기만)
# 비밀번호는 실행할 때 물어보고 /opt/hju/secrets/websight-db.env 에 chmod 600 으로 저장한다.
set -euo pipefail

NAME="${DB_CONTAINER:-hju-websight-db}"
PORT="${DB_PORT:-5433}"
SECRETS_DIR="${SECRETS_DIR:-/opt/hju/secrets}"
SECRETS="$SECRETS_DIR/websight-db.env"

if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
  echo "이미 $NAME 컨테이너가 있습니다. 새로 만들지 않습니다."; exit 0
fi
if ss -ltn | grep -qE "127\.0\.0\.1:$PORT\b|\*:$PORT\b|:::$PORT\b"; then
  echo "포트 $PORT 을 다른 프로그램이 쓰고 있습니다. DB_PORT=다른번호 로 다시 실행하세요."; exit 1
fi

mkdir -p "$SECRETS_DIR" && chmod 700 "$SECRETS_DIR"
read -rsp "websight_owner 비밀번호(새로 정함): " OWNER_PW; echo
read -rsp "websight_app 비밀번호(새로 정함, 앱 .env 에 넣음): " APP_PW; echo
[ ${#OWNER_PW} -ge 12 ] && [ ${#APP_PW} -ge 12 ] || { echo "비밀번호는 12자 이상"; exit 1; }
umask 077
printf 'WEBSIGHT_DB_OWNER_PASSWORD=%s\nWEBSIGHT_DB_APP_PASSWORD=%s\n' "$OWNER_PW" "$APP_PW" > "$SECRETS"

docker run -d --name "$NAME" --restart unless-stopped \
  -e POSTGRES_USER=websight_owner -e POSTGRES_PASSWORD="$OWNER_PW" -e POSTGRES_DB=websight \
  -e TZ=Asia/Seoul \
  -p "127.0.0.1:$PORT:5432" -v hju-websight-pg:/var/lib/postgresql \
  postgres:18

echo "DB 시작 대기..."
for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U websight_owner -d websight >/dev/null 2>&1 && break; sleep 1; done

docker exec -i "$NAME" psql -v ON_ERROR_STOP=1 -U websight_owner -d websight \
  -v app_pw="$APP_PW" <<'SQL'
CREATE ROLE websight_app LOGIN PASSWORD :'app_pw';
CREATE SCHEMA IF NOT EXISTS websight AUTHORIZATION websight_owner;
GRANT CONNECT ON DATABASE websight TO websight_app;
GRANT USAGE ON SCHEMA websight TO websight_app;
ALTER DEFAULT PRIVILEGES FOR ROLE websight_owner IN SCHEMA websight GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO websight_app;
ALTER DEFAULT PRIVILEGES FOR ROLE websight_owner IN SCHEMA websight GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO websight_app;
SQL

echo "완료. 앱 .env.production.local 의 WEBSIGHT_DATABASE_URL:"
echo "  postgresql://websight_app:<websight_app 비밀번호>@127.0.0.1:$PORT/websight"
echo "비밀번호 사본: $SECRETS (chmod 600)"
