import { unstable_cache } from "next/cache";
import { collectUniversityComparison } from "../../collectors/university-comparison";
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
      if (result.rows.every(row => row.searchResults === null)) throw new Error("Naver search failed for every school");
      return result;
    },
    ["university-comparison-v4", keys],
    { revalidate: 7 * 24 * 60 * 60 },
  )();
}

export async function UniversityComparison() {
  const configured = Boolean(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET);
  const comparison = configured ? await cachedComparison().catch(() => null) : null;
  return (
    <section className="panel">
      <h2>충청권 전문대학 비교</h2>
      <p className="muted">
        네이버·다음 웹문서와 유튜브 영상 검색 결과 건수, 전월 네이버 통합검색 상대 관심도를 표시합니다.
        결과 건수는 검색 횟수나 홈페이지 방문 수가 아닙니다.
      </p>
      {!comparison ? (
        <p>{configured ? "비교 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요." : "네이버 API 설정 후 비교할 수 있습니다."}</p>
      ) : (
        <>
          <p className="muted">
            관심도 기준: {comparison.periodStart} ~ {comparison.periodEnd} · 수집:{" "}
            {new Date(comparison.fetchedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} · 기본
            갱신 주기: 1주일
          </p>
          <ComparisonTable rows={comparison.rows} />
          <details className="disclosure">
            <summary>종합 순위는 이렇게 정합니다</summary>
            <ol>
              <li><strong>검색 노출(50%)</strong>: 네이버 웹문서·다음 웹문서·유튜브 영상 검색 결과 건수에서 각각 순위를 매긴 뒤 평균합니다. 사이트마다 건수 규모가 달라도 한 사이트가 결과를 좌우하지 않습니다.</li>
              <li><strong>검색 관심도(50%)</strong>: 실제 사람들이 검색한 정도를 보여 주는 네이버 데이터랩 상대 관심도의 순위입니다.</li>
              <li>두 순위를 평균해 작은 순서로 종합 순위를 매기며, 같은 값은 같은 순위입니다. 한 대학이라도 값을 가져오지 못한 항목(예: API 키가 없는 사이트)은 모든 대학에서 함께 빼고 계산해 같은 조건으로 비교합니다.</li>
              <li>결과 건수는 그 이름이 나오는 문서·영상 수라서 동명 단어나 다른 기관 문서가 섞일 수 있습니다. 유튜브 건수는 유튜브가 알려 주는 추정치입니다.</li>
              <li>관심도는 두 요청에 공통으로 포함한 혜전대학교를 기준으로 보정한 상대값이며, 반올림 오차가 있을 수 있습니다.</li>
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
