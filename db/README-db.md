# PostgreSQL 격리 — 후보 A / B

비밀번호·연결문자열은 이 문서에 **없음**. DBA가 서버34에서만 설정.

공통 DDL: [`001_websight_schema.sql`](./001_websight_schema.sql)  
선호: **어느 인스턴스든 schema `websight`** (+ role `websight_app`).

## 주간 순위 기록 적용

앱 배포 전에 기존 DB에 [`008_weekly_rank_history.sql`](./008_weekly_rank_history.sql)을 적용합니다. 이 파일은 기존 스냅샷 중 아직 남아 있는 정기 수집 기록을 보관 테이블로 복사하며, 여러 번 실행해도 중복되지 않습니다. 이미 삭제된 기록은 복구할 수 없습니다. 앱 DB 역할에 새 테이블의 SELECT, INSERT, UPDATE 권한도 필요합니다. 원본 스냅샷의 만료 정책은 그대로 유지됩니다.

## 지식자료 분리 적용

[`009_knowledge_docs.sql`](./009_knowledge_docs.sql)은 지식자료(PDF 본문·쪽별 임베딩·이미지)를 `websight.app_state` 한 줄에서 꺼내 `websight.knowledge_docs`에 자료당 한 줄로 옮깁니다. 지식iN 감지나 답변 저장처럼 작은 변경이 더 이상 모든 자료를 다시 쓰지 않습니다. 여러 번 실행해도 중복되지 않고, `websight_app` 역할이 있으면 권한도 함께 부여합니다.

새 코드를 빌드한 다음, 이 파일 적용과 앱 재시작을 이어서 합니다. 적용 직후부터 재시작 전까지 이전 코드에서는 지식자료가 비어 보입니다.

## 후보 A — ai-helper / DB `academic` (문서상 1순위)

| 항목 | 내용 |
|------|------|
| 인스턴스 | 서버34 Docker `hyejeon-academic-db` |
| DB | `academic` |
| 기존 schema | `v3` — **혼재 금지** |
| websight | `\c academic` → `CREATE SCHEMA websight;` → 001 DDL |
| 강한 격리 대안 | 동일 인스턴스에 **별도 DB** `websight` |
| 앱 env | `WEBSIGHT_DATABASE_URL` + `DB_SCHEMA=websight` |

```bash
# DBA 예시 (비밀번호는 서버에서만)
psql "$ACADEMIC_ADMIN_URL" -f db/001_websight_schema.sql
```

## 후보 B — HJU-IR / `hju-ir-db`

| 항목 | 내용 |
|------|------|
| 인스턴스 | 서버34 IR PostgreSQL (문서명 `hju-ir-db`; **실제 DB name은 서버 env 확인**) |
| 기존 | IR public/app — **혼재 금지** |
| websight | 동일 schema `websight` + 001 DDL |
| 주의 | PostgREST 스키마 화이트리스트에 `websight`가 **자동 노출되지 않게** 확인 |
| 앱 env | 서버 deploy env에만 PG URL 설정 |

```bash
# DBA 예시 — 실제 DB명은 서버에서 확인 후
psql "$IR_ADMIN_URL" -f db/001_websight_schema.sql
```

## 선택 가이드 (미승인 권고)

1. **A + schema `websight`** — 접근 경로가 문서상 더 명확.
2. A 인스턴스에서 **별도 DB `websight`** — DBA 가능 시 더 강한 격리.
3. B — IR 백업·PostgREST 경계 합의 가능할 때.

앱 코드는 A/B 모두 동일. 연결 URL만 바꿈.
