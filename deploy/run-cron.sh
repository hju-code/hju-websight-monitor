#!/usr/bin/env bash
# Vercel Cron 대신 서버 crontab 에서 정기 작업을 부른다.  사용: run-cron.sh daily | weekly
# CRON_SECRET 은 .env.production.local 에서 읽고 명령줄·로그에 남기지 않는다.
set -euo pipefail

JOB="${1:?사용법: run-cron.sh daily|weekly}"
case "$JOB" in daily|weekly) ;; *) echo "daily 또는 weekly" >&2; exit 2 ;; esac

ROOT="${WEBSIGHT_ROOT:-/opt/hju/hju-websight-monitor}"
ENV_FILE="$ROOT/.env.production.local"
BASE_PATH="$(grep -E '^WEBSIGHT_BASE_PATH=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '\r"' || true)"
SECRET="$(grep -E '^CRON_SECRET=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '\r"')"
[ -n "$SECRET" ] || { echo "CRON_SECRET 이 비어 있음" >&2; exit 1; }

URL="http://127.0.0.1:3040${BASE_PATH}/api/cron/${JOB}"
echo "[$(date '+%F %T')] $JOB start"
# 헤더를 표준입력으로 넘겨 프로세스 목록에 비밀값이 보이지 않게 한다
printf 'Authorization: Bearer %s\n' "$SECRET" | curl -fsS --max-time 900 -H @- "$URL"
echo
echo "[$(date '+%F %T')] $JOB done"
