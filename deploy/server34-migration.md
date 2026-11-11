# WebSight → 학교 34번 서버 이전 (Vercel + Neon 에서)

| 항목 | 값 |
|------|-----|
| 공개 주소 | `https://invite.hj.ac.kr/websight` (초청장 도메인의 하위 경로, 새 DNS 불필요) |
| 앱 폴더 | `/opt/hju/hju-websight-monitor` |
| PM2 이름 / 포트 | `hju-websight-monitor` / `127.0.0.1:3040` |
| DB | 전용 Docker 컨테이너 `hju-websight-db` (PostgreSQL 18, `127.0.0.1:5433`, DB `websight`) |
| 정기 작업 | 서버 crontab → `deploy/run-cron.sh daily|weekly` (Vercel Cron 대신) |
| 백업 | 매일 03:50 `pg_dump` → `/opt/hju/backups/websight` (14일) |

같은 서버의 다른 앱(IR 3000, AI Helper 3001, 초청장 3002, 번역 3050)의 폴더·PM2·DB·Nginx 블록은 건드리지 않는다.
`pm2 restart all` / `pm2 update` 는 쓰지 않는다.

## 0. 서버 사전 확인

```bash
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
nvm ls 22 || nvm install 22  # PDF 추출(pdfjs-dist 6)에 Node 22 필요. 서버 기본 Node(20)는 바꾸지 않고 WebSight 만 22로 실행
docker ps --format '{{.Names}}\t{{.Ports}}'   # 기존 DB 컨테이너 이름·포트 확인
ss -ltn | grep -E ':(3040|5433)\b' || echo "3040, 5433 비어 있음"
timedatectl | grep "Time zone"                # 34번은 Etc/UTC → cron.server34 는 UTC 시각으로 적혀 있다(서버 시간대는 바꾸지 않는다)
curl -sS -o /dev/null -w "%{http_code}\n" https://openapi.naver.com/   # 바깥 연결 확인
```

## 1. 코드 올리기 (이 저장소, 브랜치 `server34-subpath`)

저장소가 비공개이므로 서버에 **읽기 전용 배포 키**를 만든다. GitHub 배포 키는 저장소마다 하나씩이라
WebSight 와 번역 저장소용 키를 따로 만들고 `~/.ssh/config` 별칭으로 나눈다(IR 의 `github-hju-ir-code` 와 같은 방식).

```bash
ssh-keygen -t ed25519 -N "" -C "server34 websight deploy (read-only)" -f ~/.ssh/github_websight
cat >> ~/.ssh/config <<'EOF'

Host github-websight
  HostName github.com
  User git
  IdentityFile ~/.ssh/github_websight
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config
cat ~/.ssh/github_websight.pub      # 이 한 줄(공개키)을 GitHub 저장소 Settings → Deploy keys 에 "Allow write access" 끄고 등록
ssh -T git@github-websight          # "successfully authenticated" 나오면 성공
```

```bash
sudo mkdir -p /opt/hju && sudo chown $USER:$USER /opt/hju
cd /opt/hju && git clone -b server34-subpath git@github-websight:namhjelec0-afk/hju-websight-monitor.git hju-websight-monitor
cd hju-websight-monitor && chmod +x deploy/*.sh
```

## 2. 전용 DB 만들기

```bash
bash deploy/db-container.sh      # 비밀번호 두 개를 물어본다(12자 이상). 사본: /opt/hju/secrets/websight-db.env
```

## 3. Neon 데이터 받기 (Neon 요금제를 올려 한도가 풀린 뒤)

Neon 은 PostgreSQL 18 이므로 같은 버전의 `pg_dump` 를 Docker 로 쓴다(서버에 설치할 것 없음).
연결 주소는 Neon 콘솔 → Connect → **풀러가 아닌(unpooled)** 주소. 명령 기록에 남지 않게 입력받는다.

```bash
read -rsp "Neon 연결 주소(unpooled): " NEON_URL; echo
docker run --rm -e NEON_URL="$NEON_URL" postgres:18 \
  sh -c 'pg_dump "$NEON_URL" -Fc --no-owner --no-acl -n websight' > ~/websight-neon.dump
unset NEON_URL
ls -lh ~/websight-neon.dump
```

비교용 건수(Neon 에서):

```bash
read -rsp "Neon 연결 주소: " NEON_URL; echo
docker run --rm -e NEON_URL="$NEON_URL" postgres:18 psql "$NEON_URL" -c "
SELECT 'accounts', count(*) FROM websight.accounts UNION ALL SELECT 'keywords', count(*) FROM websight.keywords UNION ALL
SELECT 'runs', count(*) FROM websight.runs UNION ALL SELECT 'rank_snapshots', count(*) FROM websight.rank_snapshots UNION ALL
SELECT 'rank_daily', count(*) FROM websight.rank_daily UNION ALL SELECT 'app_state', count(*) FROM websight.app_state;"
unset NEON_URL
```

> 받은 덤프를 PC 로 받아 전달하는 경우에도 파일 이름 끝이 `.dump` 이면 됩니다. 일반 SQL(`.sql`, `.sql.gz`)도 받습니다.

## 4. 데이터 넣기

```bash
cd /opt/hju/hju-websight-monitor
bash deploy/import-neon-dump.sh ~/websight-neon.dump     # 끝에 건수가 나온다 → 3단계 숫자와 비교
```

데이터 없이 새로 시작하는 경우(덤프가 없을 때)만:

```bash
for f in db/00*.sql; do docker exec -i hju-websight-db psql -v ON_ERROR_STOP=1 -U websight_owner -d websight < "$f"; done
docker exec -i hju-websight-db psql -U websight_owner -d websight -c "GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA websight TO websight_app; GRANT USAGE,SELECT,UPDATE ON ALL SEQUENCES IN SCHEMA websight TO websight_app;"
```

## 5. 환경변수

```bash
cp deploy/env.server34.example .env.production.local && chmod 600 .env.production.local
nano .env.production.local
```

- `WEBSIGHT_DATABASE_URL` 은 `websight_app` 계정(2단계에서 정한 비밀번호)으로.
- 네이버·카카오·유튜브·OpenAI 키와 `CRON_SECRET` 은 Vercel 프로젝트의 Production 환경변수와 같은 값을 쓴다(Vercel 대시보드에서 확인).
- `WEBSIGHT_BASE_PATH=/websight` 는 빌드 전에 있어야 한다.

## 6. 빌드·실행

서버 기본 Node 는 20 이지만 WebSight 는 Node 22 로 설치·검사·실행한다(PDF 추출 라이브러리 요구).

```bash
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
nvm exec 22 npm ci
nvm exec 22 npm test          # "# fail 0" 확인
nvm exec 22 npm run build     # 끝에 경로 목록이 나와야 한다(.next/BUILD_ID 생성)
WEBSIGHT_NODE="$(nvm which 22)" pm2 start deploy/pm2.ecosystem.config.cjs && pm2 save
sleep 5; curl -s http://127.0.0.1:3040/websight/api/health
pm2 describe hju-websight-monitor | grep "interpreter path"   # v22 경로여야 한다
```

## 7. Nginx (초청장 설정 파일에 경로 추가)

34번의 `invite.hj.ac.kr.conf` 에는 `listen 80` 블록 하나만 있다. HTTPS 는 앞단(전산소 프록시, 응답 헤더 `Server: openresty`)이
처리하고 34번에는 http 로 들어온다. 그래서 블록은 **80 블록 안**에 넣고, `X-Forwarded-Proto` 는 `https` 로 고정한다.

```bash
sudo cp /etc/nginx/conf.d/invite.hj.ac.kr.conf ~/invite.hj.ac.kr.conf.bak-$(date +%Y%m%d)
sudo nano /etc/nginx/conf.d/invite.hj.ac.kr.conf     # deploy/nginx-websight-location.conf 블록을 listen 80 블록의 location / 위에
sudo nginx -t && sudo systemctl reload nginx
curl -s https://invite.hj.ac.kr/websight/api/health
curl -s -o /dev/null -w "%{http_code}\n" https://invite.hj.ac.kr/     # 초청장 그대로인지
```

## 8. 정기 작업·백업

```bash
crontab -e      # deploy/cron.server34 의 세 줄 추가
bash deploy/run-cron.sh daily       # 한 번 직접 돌려 200/ok 확인
bash deploy/backup-db.sh
```

## 9. 확인과 정리

1. `https://invite.hj.ac.kr/websight` 에서 기존 관리자 계정으로 로그인, 키워드·질문·답변 기록·최근 순위를 Neon 시절과 대조.
2. 담당자 계정으로 로그인해 배정된 키워드만 보이는지 확인.
3. 확인이 끝나면 **Vercel 쪽을 멈춘다**: Vercel 프로젝트 `hju-websight-monitor` 의 Cron 을 끄거나 프로젝트를 일시 중지하고, 공지한 주소를 새 주소로 바꾼다.
4. Neon 은 덤프를 받은 뒤 요금제를 다시 무료로 내리거나 DB 를 정리한다(번역 서비스도 Neon 을 더 쓰지 않는다).

## 업데이트

```bash
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
cd /opt/hju/hju-websight-monitor && git pull
nvm exec 22 npm ci && nvm exec 22 npm test && nvm exec 22 npm run build
pm2 restart hju-websight-monitor --update-env
```

## 코드에서 바뀐 점 (이 브랜치)

- `WEBSIGHT_BASE_PATH` 로 하위 경로 빌드(`next.config.ts` basePath). 값이 없으면 기존처럼 루트에서 동작(Vercel 그대로).
- 화면의 `fetch("/api/...")`, 일반 `<a href>`, 로고 이미지, PDF 워커 경로에 기본 경로를 붙인다(`src/config/base-path.ts`).
- 역방향 프록시 뒤에서 같은 출처 검사가 공개 주소(`X-Forwarded-Proto/Host`)를 인정한다(`src/auth/csrf.ts`). 다른 출처 요청은 계속 막힌다.
