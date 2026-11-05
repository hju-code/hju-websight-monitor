import type { ComparisonMetric, ScoredRow } from "../../stats/comparison-ranking";

type GuideMetric = Exclude<ComparisonMetric, "overall">;
const GUIDE: Record<GuideMetric, { title: string; why: string; actions: string[] }> = {
  trend: {
    title: "검색 관심도 (실제 검색 수요)",
    why: "사람들이 네이버에서 교명을 직접 검색한 정도입니다. 종합 순위의 절반을 차지합니다.",
    actions: [
      "입시 현수막·전단·버스 광고·고교 설명회 자료에 「네이버에서 ‘혜전대학교’ 검색」 문구를 넣습니다.",
      "수시·정시 원서 접수 전후 SNS·카카오톡 채널·문자 안내에 교명 검색을 유도합니다.",
      "학과 행사·취업 성과 보도자료를 지역 언론에 정기적으로 배포해 교명을 접할 기회를 늘립니다.",
    ],
  },
  searchResults: {
    title: "네이버 웹문서 노출",
    why: "네이버가 수집한 문서 중 교명이 나오는 문서 수입니다.",
    actions: [
      "네이버 서치어드바이저(searchadvisor.naver.com)에 hj.ac.kr을 등록하고 사이트맵·RSS를 제출합니다.",
      "학과·입시 페이지의 제목과 본문에 정식 교명 ‘혜전대학교’와 학과명을 함께 씁니다.",
      "공지·행사 소식을 홈페이지에 꾸준히 올려 수집될 문서를 늘립니다.",
    ],
  },
  daumResults: {
    title: "다음 웹문서 노출",
    why: "다음이 수집한 문서 중 교명이 나오는 문서 수입니다.",
    actions: [
      "다음 웹마스터도구(webmaster.daum.net)에 사이트를 등록하고 사이트맵을 제출합니다.",
      "보도자료·공지 게시물에 정식 교명을 빠짐없이 표기합니다.",
    ],
  },
  youtubeResults: {
    title: "유튜브 영상 노출",
    why: "유튜브 검색에서 교명과 관련된 영상 수(유튜브 추정치)입니다.",
    actions: [
      "공식 채널에 학과 소개·캠퍼스 투어·입시 Q&A 영상을 정기적으로 올립니다(쇼츠 포함).",
      "영상 제목·설명·태그에 ‘혜전대학교’와 학과명을 넣습니다.",
      "재학생·교직원이 참여하는 콘텐츠로 업로드 빈도를 유지합니다.",
    ],
  },
};
const ORDER: GuideMetric[] = ["trend", "searchResults", "daumResults", "youtubeResults"];

/** Practical ways to raise the overall rank, starting with the metrics where the home school ranks lowest. */
export function RankGuide({ home, rows, ranks }: { home: string; rows: ScoredRow[]; ranks: Record<ComparisonMetric, Map<string, number>> }) {
  const total = rows.length;
  const overall = ranks.overall.get(home);
  const items = ORDER.flatMap(metric => { const rank = ranks[metric].get(home); return rank ? [{ metric, rank }] : []; })
    .sort((a, b) => b.rank - a.rank || (a.metric === "trend" ? -1 : b.metric === "trend" ? 1 : 0));
  if (!items.length) return null;
  const [first, ...rest] = items;
  const card = ({ metric, rank }: { metric: GuideMetric; rank: number }, open: boolean) => (
    <details key={metric} className="rank-guide-item" open={open}>
      <summary><strong>{GUIDE[metric].title}</strong> <span className="metric-rank">{rank}위</span><span className="muted"> / {total}개 대학</span></summary>
      <p className="muted">{GUIDE[metric].why}</p>
      <ul>{GUIDE[metric].actions.map(a => <li key={a}>{a}</li>)}</ul>
    </details>
  );
  return <section className="rank-guide" aria-label="종합 순위를 올리는 방법">
    <h3>종합 순위를 올리는 방법 {overall ? <span className="muted">· 현재 {home} 종합 {overall}위 / {total}개 대학</span> : null}</h3>
    <p className="muted">순위가 낮은 지표부터 보여 줍니다. 모두 학교가 직접 실행할 수 있는 방법이며, 효과는 다음 주기(1주일) 수집부터 반영됩니다.</p>
    {card(first, true)}
    {rest.map(item => card(item, false))}
    <p className="muted">지식iN 검토 화면에서 혜전대 관련 질문에 정확한 답변을 꾸준히 다는 것도 교명 노출과 검색 관심을 함께 높입니다.</p>
  </section>;
}
