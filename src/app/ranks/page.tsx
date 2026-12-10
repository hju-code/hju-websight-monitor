import { PageHeader } from "../../components/PageHeader";
import { requireRole } from "../../auth/session";
import { listWeeklyRanksFromStore } from "../../db/store";
import { weeklyHistory } from "../../stats/rank-history";
import { RankAnalysis } from "../stats/RankAnalysis";

export const dynamic = "force-dynamic";

export default async function RanksPage() {
  const [history, user] = await Promise.all([listWeeklyRanksFromStore().then(weeklyHistory).catch(() => null), requireRole(["admin", "assignee"])]);
  return <><PageHeader eyebrow="혜전대학교" title="주간 순위 기록">매주 자동 수집한 검색 순위와 지난주의 변화를 확인하세요.</PageHeader>
    <section className="panel">
      <p className="muted">매주 월요일 오전 6시 45분경 자동 수집한 결과를 보관합니다. 순위는 검색 결과에서 혜전대학교가 발견된 위치이며, 순위 숫자가 낮을수록 높습니다. 결과 제목과 본문은 저장하지 않습니다.</p>
      {user ? <RankAnalysis /> : <p className="muted">AI 분석은 로그인 후 사용할 수 있습니다.</p>}
      {history === null ? <p>기록을 불러오지 못했습니다. 관리자에게 저장소 상태를 확인해 달라고 요청해 주세요.</p> : history.length === 0 ? <p>보관된 주간 자동 수집 기록이 없습니다.</p> : history.map(week => <details key={week.week} open={week === history[0]}>
        <summary>{week.week}부터 시작하는 주 · {week.rows.length}건</summary>
        <div className="table-scroll"><table><thead><tr><th>키워드</th><th>사이트</th><th>이번 주</th><th>이전 주</th><th>변화</th><th>검색결과 건수</th><th>수집 시각</th></tr></thead><tbody>
          {week.rows.map(r => <tr key={`${r.phrase}-${r.engine}-${r.tab}`}><td>{r.phrase}</td><td>{r.engine} / {r.tab}</td><td>{r.schoolStatus === "ok" && r.schoolRank != null ? `${r.schoolRank}위` : ({ not_found: "미발견", error: "오류", skipped: "미수집", ok: "—" }[r.schoolStatus])}</td><td>{r.previousRank != null ? `${r.previousRank}위` : "비교 불가"}</td><td>{r.change == null ? "—" : r.change > 0 ? `▲ ${r.change}단계 상승` : r.change < 0 ? `▼ ${-r.change}단계 하락` : "변동 없음"}</td><td>{r.resultTotal == null ? "—" : r.resultTotal.toLocaleString("ko-KR")}</td><td>{new Date(r.collectedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</td></tr>)}
        </tbody></table></div>
      </details>)}
    </section></>;
}
