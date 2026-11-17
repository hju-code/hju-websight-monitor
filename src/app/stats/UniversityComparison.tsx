import { unstable_cache } from "next/cache";
import { collectUniversityComparison, MONTHLY_CAP, UNIVERSITY_COMPARISON_TAG } from "../../collectors/university-comparison";
import { ComparisonTable } from "./ComparisonTable";

/**
 * Cache only successful fetches for a week. A run where every Naver count failed throws instead of
 * being stored, and the cache key carries which optional keys are configured, so adding the Daum or
 * YouTube key shows up on the next view instead of after a week.
 */
function cachedComparison() {
  const kakaoKey = process.env.KAKAO_REST_API_KEY || undefined;
  const youtubeKey = process.env.YOUTUBE_API_KEY || undefined;
  const keys = `daum:${kakaoKey ? 1 : 0},youtube:${youtubeKey ? 1 : 0}`;
  return unstable_cache(
    async () => {
      const clientId = process.env.NAVER_CLIENT_ID;
      const clientSecret = process.env.NAVER_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        throw new Error("NAVER API credentials are not configured");
      }
      const result = await collectUniversityComparison({ clientId, clientSecret, kakaoKey, youtubeKey });
      if (result.rows.every(row => row.searchResults === null && row.newsMonthly === null)) throw new Error("Naver search failed for every school");
      return result;
    },
    ["university-comparison-v6-monthly", keys],
    { revalidate: 7 * 24 * 60 * 60, tags: [UNIVERSITY_COMPARISON_TAG] },
  )();
}

const monthLabel = (date: string) => `${Number(date.slice(0, 4))}년 ${Number(date.slice(5, 7))}월`;
const dotted = (date: string) => `${date.slice(0, 4)}. ${Number(date.slice(5, 7))}. ${Number(date.slice(8, 10))}.`;

export async function UniversityComparison() {
  const configured = Boolean(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET);
  const comparison = configured ? await cachedComparison().catch(() => null) : null;
  return (
    <section className="panel">
      <h2>충청권 전문대학 비교{comparison ? ` (${monthLabel(comparison.periodStart)} 기준)` : ""}</h2>
      {!comparison ? (
        <p>{configured ? "비교 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요." : "네이버 API 설정 후 비교할 수 있습니다."}</p>
      ) : (
        <>
          <dl className="criteria-box">
            <div><dt>평가 기간</dt><dd>{dotted(comparison.periodStart)}∼{dotted(comparison.periodEnd)} (전월 1개월)</dd></div>
            <div><dt>평가 방법</dt><dd>종합 순위 = <strong>검색 노출 50%</strong>(전월에 새로 나온 네이버 뉴스·네이버 블로그·다음 웹문서·유튜브 영상 수의 사이트별 순위 평균) + <strong>검색 관심도 50%</strong>(네이버 데이터랩 전월 상대 관심도 순위)</dd></div>
            <div><dt>갱신</dt><dd>1주일마다 다시 집계 · 마지막 집계 {new Date(comparison.fetchedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" })}</dd></div>
          </dl>
          <ComparisonTable rows={comparison.rows} />
          <details className="disclosure">
            <summary>평가 기준 자세히 보기</summary>
            <ol>
              <li><strong>평가 기간</strong>: 매달 전월 1일부터 말일까지(한국 시간)를 기준으로 합니다. 이번 달 활동은 다음 달 1일 이후 첫 갱신부터 반영됩니다.</li>
              <li><strong>검색 노출(50%)</strong>: 평가 기간에 새로 나온 네이버 뉴스 기사, 네이버 블로그 글, 다음 웹문서, 유튜브 영상 중 교명이 들어간 건수를 사이트별로 순위 매긴 뒤 평균합니다. 사이트마다 건수 규모가 달라도 한 사이트가 결과를 좌우하지 않습니다.</li>
              <li><strong>검색 관심도(50%)</strong>: 평가 기간에 사람들이 네이버에서 교명을 검색한 정도(데이터랩 상대값)의 순위입니다. 혜전대학교를 기준으로 두 요청을 보정하며 반올림 오차가 있을 수 있습니다.</li>
              <li>두 순위를 평균해 작은 순서로 종합 순위를 매기며, 같은 값은 같은 순위입니다. 한 대학이라도 값을 가져오지 못한 항목(예: API 키가 없는 사이트)은 모든 대학에서 함께 빼고 계산합니다.</li>
              <li>뉴스·블로그·다음은 최신 {MONTHLY_CAP.toLocaleString("ko-KR")}건까지 확인하며, 이를 넘으면 「{MONTHLY_CAP.toLocaleString("ko-KR")}+」로 표시합니다. 유튜브 건수는 유튜브가 알려 주는 추정치입니다.</li>
              <li>네이버 웹문서 누적 건수는 지금까지 쌓인 전체 문서 수로, 오래된 문서까지 포함하므로 순위에는 넣지 않고 참고로만 보여 줍니다.</li>
              <li>건수는 교명이 들어간 글 수이며 검색 횟수나 홈페이지 방문 수가 아닙니다. 동명 단어나 다른 기관 글이 섞일 수 있습니다.</li>
            </ol>
          </details>
          {!comparison.trendAvailable && (
            <p role="status">
              상대 관심도를 가져오지 못했습니다. 데이터랩 API 권한과 제공 상태를 확인해 주세요.
            </p>
          )}
        </>
      )}
    </section>
  );
}
