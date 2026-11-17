"use client";
import { useMemo, useState } from "react";
import { DEFAULT_COMPARISON_METRIC, rankBy, scoreRows, sortBy, type ComparisonMetric, type RankableRow } from "../../stats/comparison-ranking";
import { RankGuide } from "./RankGuide";

const HOME = "혜전대학교";
const SORTS: { metric: ComparisonMetric; label: string }[] = [
  { metric: "overall", label: "종합" },
  { metric: "trend", label: "관심도" },
  { metric: "newsMonthly", label: "뉴스" },
  { metric: "blogMonthly", label: "블로그" },
  { metric: "daumMonthly", label: "다음" },
  { metric: "youtubeMonthly", label: "유튜브" },
  { metric: "searchResults", label: "누적(참고)" },
];
type CountColumn = Exclude<ComparisonMetric, "overall" | "trend">;
const COUNT_COLUMNS: { metric: CountColumn; label: string }[] = [
  { metric: "newsMonthly", label: "네이버 뉴스" },
  { metric: "blogMonthly", label: "네이버 블로그" },
  { metric: "daumMonthly", label: "다음 웹문서" },
  { metric: "youtubeMonthly", label: "유튜브 영상" },
  { metric: "searchResults", label: "네이버 웹문서 누적(참고)" },
];

/** University comparison: rank column follows the active sort; every metric shows its own rank beside the value. */
export function ComparisonTable({ rows }: { rows: RankableRow[] }) {
  const [key, setKey] = useState<ComparisonMetric>(DEFAULT_COMPARISON_METRIC);
  const [direction, setDirection] = useState<"desc" | "asc">("desc");
  const scored = useMemo(() => scoreRows(rows), [rows]);
  const ranks = useMemo(() => Object.fromEntries(SORTS.map(s => [s.metric, rankBy(scored, s.metric)])) as Record<ComparisonMetric, Map<string, number>>, [scored]);
  const sorted = useMemo(() => sortBy(scored, key, direction), [scored, key, direction]);
  // Only Daum and YouTube use keys of their own; an all-empty Naver column means the API call failed (e.g. no permission).
  const missingLabel = (metric: ComparisonMetric) => {
    const allEmpty = !scored.some(r => metric !== "overall" && r[metric] !== null);
    if (!allEmpty) return "조회 불가";
    return metric === "daumMonthly" || metric === "youtubeMonthly" ? "키 없음" : "조회 불가(API 권한 확인)";
  };

  function choose(next: ComparisonMetric) {
    if (key === next) setDirection(d => (d === "desc" ? "asc" : "desc"));
    else { setKey(next); setDirection("desc"); }
  }
  const ariaSort = (metric: ComparisonMetric) => (key === metric ? (direction === "desc" ? "descending" : "ascending") : "none");
  const arrow = (metric: ComparisonMetric) => (key === metric ? (direction === "desc" ? "▼" : "▲") : "↕");
  const sub = (metric: ComparisonMetric, name: string) => { const r = ranks[metric].get(name); return r ? <span className="metric-rank">{r}위</span> : null; };
  const header = (metric: ComparisonMetric, label: string) => <th scope="col" aria-sort={ariaSort(metric)}><button type="button" className="th-sort" onClick={() => choose(metric)}>{label} <span aria-hidden="true">{arrow(metric)}</span></button></th>;

  return <>
    <RankGuide home={HOME} rows={scored} ranks={ranks} />
    <div className="sort-toolbar" role="group" aria-label="정렬 기준">
      <span className="muted">정렬</span>
      {SORTS.map(s => <button key={s.metric} type="button" className={key === s.metric ? "chip is-active" : "chip"} onClick={() => choose(s.metric)}>{s.label} {arrow(s.metric)}</button>)}
    </div>
    <div className="table-scroll">
      <table className="comparison-table">
        <thead><tr>
          <th scope="col">순위</th>
          <th scope="col">대학</th>
          {header("overall", "종합")}
          {header("trend", "상대 검색 관심도")}
          {COUNT_COLUMNS.map(c => <th key={c.metric} scope="col" className={c.metric === "searchResults" ? "reference-cell" : undefined} aria-sort={ariaSort(c.metric)}><button type="button" className="th-sort" onClick={() => choose(c.metric)}>{c.label} <span aria-hidden="true">{arrow(c.metric)}</span></button></th>)}
        </tr></thead>
        <tbody>
          {sorted.map(row => {
            const rank = ranks[key].get(row.university);
            return <tr key={row.university} className={row.university === HOME ? "is-home" : undefined}>
              <td className="rank-cell">{rank != null ? <strong>{rank}위</strong> : <span className="muted">—</span>}</td>
              <td>{row.university}</td>
              <td>{row.overallScore === null ? "—" : <>{sub("overall", row.university)}<span className="muted">평균 {row.overallScore.toFixed(1)}</span></>}</td>
              <td>{row.trend === null ? "조회 불가" : <>{sub("trend", row.university)}{row.trend.toFixed(1)}</>}</td>
              {COUNT_COLUMNS.map(c => <td key={c.metric} className={c.metric === "searchResults" ? "reference-cell" : undefined}>{row[c.metric] === null ? <span className="muted">{missingLabel(c.metric)}</span> : <>{c.metric !== "searchResults" && sub(c.metric, row.university)}{row[c.metric]!.toLocaleString("ko-KR")}{c.metric !== "searchResults" && c.metric !== "youtubeMonthly" && row.capped?.[c.metric] ? "+" : ""}</>}</td>)}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </>;
}
