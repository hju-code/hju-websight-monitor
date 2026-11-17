import { getNaverApiMode, naverAuthHeaders, naverSearchUrl } from "./naver-client";
import { normalizeComparison, type TrendSeries } from "./trend-comparison";
export const UNIVERSITIES = ["혜전대학교", "백석문화대학교", "아주자동차대학교", "신성대학교", "연암대학교", "충남도립대학교"] as const;

/** New documents per school in the evaluation month; these drive the exposure ranking. */
export type MonthlyMetric = "newsMonthly" | "blogMonthly" | "daumMonthly" | "youtubeMonthly";
/** Cache tag for the weekly comparison; a manual collection expires it so the next view fetches again. */
export const UNIVERSITY_COMPARISON_TAG = "university-comparison";
/** Newest-first lists are read up to this many items; a month beyond it is shown as "1,000건 이상". */
export const MONTHLY_CAP = 1000;

/**
 * Monthly counts are null when the provider failed or its key is missing. searchResults is the
 * cumulative Naver web-document count, kept only as a reference column.
 */
export interface ComparisonRow {
  university: string;
  searchResults: number | null;
  newsMonthly: number | null;
  blogMonthly: number | null;
  daumMonthly: number | null;
  youtubeMonthly: number | null;
  trend: number | null;
  capped?: Partial<Record<MonthlyMetric, boolean>>;
}
export interface UniversityComparison { rows: ComparisonRow[]; periodStart: string; periodEnd: string; fetchedAt: string; trendAvailable: boolean }

const KST_MS = 9 * 60 * 60 * 1000;
/** The calendar month before `now` in Korea, as YYYY-MM-DD bounds. */
export function previousMonth(now: Date) {
  const korea = new Date(now.getTime() + KST_MS);
  const first = new Date(Date.UTC(korea.getUTCFullYear(), korea.getUTCMonth() - 1, 1));
  const last = new Date(Date.UTC(korea.getUTCFullYear(), korea.getUTCMonth(), 0));
  return { start: first.toISOString().slice(0, 10), end: last.toISOString().slice(0, 10) };
}
const kstDate = (value: string | undefined) => {
  const t = value ? Date.parse(value) : NaN;
  return Number.isFinite(t) ? new Date(t + KST_MS).toISOString().slice(0, 10) : null;
};

/**
 * Counts newest-first items whose date falls in [start, end], paging until the list passes the start date.
 * Returns null when a page request fails; capped when the page budget ran out still inside the period.
 */
export async function countInPeriod(
  fetchPage: (page: number) => Promise<{ dates: (string | null)[]; last: boolean } | null>,
  maxPages: number, start: string, end: string,
): Promise<{ count: number; capped: boolean } | null> {
  let count = 0;
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchPage(page);
    if (!result) return null;
    for (const date of result.dates) {
      if (!date || date > end) continue;
      if (date < start) return { count, capped: false };
      count++;
    }
    if (result.last) return { count, capped: false };
  }
  return { count, capped: true };
}

export async function collectUniversityComparison(opts: { clientId: string; clientSecret: string; kakaoKey?: string; youtubeKey?: string; now?: Date; fetcher?: typeof fetch }): Promise<UniversityComparison> {
  const now = opts.now ?? new Date(); const { start, end } = previousMonth(now);
  const fetcher = opts.fetcher ?? fetch; const headers = naverAuthHeaders(opts.clientId, opts.clientSecret);
  const json = async <T,>(url: URL, init?: RequestInit): Promise<T | null> => {
    try {
      const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(8000) });
      return response.ok ? await response.json() as T : null;
    } catch { return null; }
  };

  async function cumulative(name: string): Promise<number | null> {
    const url = new URL(naverSearchUrl("webkr")); url.searchParams.set("query", name); url.searchParams.set("display", "1");
    const total = (await json<{ total?: unknown }>(url, { headers }))?.total;
    return typeof total === "number" && Number.isSafeInteger(total) && total >= 0 ? total : null;
  }
  /** Naver news (pubDate) or blog (postdate YYYYMMDD), newest first, 100 per page up to MONTHLY_CAP. */
  function naverMonthly(resource: "news" | "blog") {
    return (name: string) => countInPeriod(async page => {
      const url = new URL(naverSearchUrl(resource));
      for (const [k, v] of Object.entries({ query: name, display: "100", start: String(page * 100 + 1), sort: "date" })) url.searchParams.set(k, v);
      const body = await json<{ items?: { pubDate?: string; postdate?: string }[] }>(url, { headers });
      if (!body || !Array.isArray(body.items)) return null;
      const dates = body.items.map(item => resource === "blog"
        ? (/^\d{8}$/.test(item.postdate ?? "") ? `${item.postdate!.slice(0, 4)}-${item.postdate!.slice(4, 6)}-${item.postdate!.slice(6)}` : null)
        : kstDate(item.pubDate));
      return { dates, last: body.items.length < 100 };
    }, MONTHLY_CAP / 100, start, end);
  }
  /** Daum web documents (datetime), newest first, 50 per page up to MONTHLY_CAP. */
  function daumMonthly(name: string) {
    if (!opts.kakaoKey) return Promise.resolve(null);
    return countInPeriod(async page => {
      const url = new URL("https://dapi.kakao.com/v2/search/web");
      for (const [k, v] of Object.entries({ query: name, sort: "recency", size: "50", page: String(page + 1) })) url.searchParams.set(k, v);
      const body = await json<{ meta?: { is_end?: boolean }; documents?: { datetime?: string }[] }>(url, { headers: { Authorization: `KakaoAK ${opts.kakaoKey}` } });
      if (!body || !Array.isArray(body.documents)) return null;
      return { dates: body.documents.map(d => kstDate(d.datetime)), last: body.meta?.is_end !== false };
    }, MONTHLY_CAP / 50, start, end);
  }
  /** YouTube filters by publish date itself; one search.list call (100 quota units) per school, an estimate. */
  async function youtubeMonthly(name: string): Promise<number | null> {
    if (!opts.youtubeKey) return null;
    const after = new Date(`${start}T00:00:00+09:00`).toISOString();
    const before = new Date(Date.parse(`${end}T00:00:00+09:00`) + 24 * 60 * 60 * 1000).toISOString();
    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    for (const [k, v] of Object.entries({ part: "id", type: "video", q: name, maxResults: "1", regionCode: "KR", publishedAfter: after, publishedBefore: before, key: opts.youtubeKey })) url.searchParams.set(k, v);
    const total = (await json<{ pageInfo?: { totalResults?: unknown } }>(url))?.pageInfo?.totalResults;
    return typeof total === "number" && Number.isSafeInteger(total) && total >= 0 ? total : null;
  }
  async function trend(names: readonly string[]): Promise<TrendSeries[] | null> {
    const url = new URL(getNaverApiMode() === "legacy" ? "https://openapi.naver.com/v1/datalab/search" : "https://naverapihub.apigw.ntruss.com/search-trend/v1/search");
    const body = await json<{ results?: unknown }>(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ startDate: start, endDate: end, timeUnit: "month", keywordGroups: names.map(name => ({ groupName: name, keywords: [name] })) }) });
    if (!body || !Array.isArray(body.results)) return null;
    return body.results.filter((x): x is TrendSeries => !!x && typeof x.title === "string" && Array.isArray(x.data) && x.data.every((p: unknown) => !!p && typeof p === "object" && typeof (p as { period?: unknown }).period === "string" && typeof (p as { ratio?: unknown }).ratio === "number"));
  }

  const perSchool = (fn: (name: string) => Promise<unknown>) => Promise.all(UNIVERSITIES.map(fn));
  const [counts, news, blog, daum, youtube, first, second] = await Promise.all([
    perSchool(cumulative) as Promise<(number | null)[]>,
    perSchool(naverMonthly("news")) as Promise<({ count: number; capped: boolean } | null)[]>,
    perSchool(naverMonthly("blog")) as Promise<({ count: number; capped: boolean } | null)[]>,
    perSchool(daumMonthly) as Promise<({ count: number; capped: boolean } | null)[]>,
    perSchool(youtubeMonthly) as Promise<(number | null)[]>,
    trend(UNIVERSITIES.slice(0, 5)), trend([UNIVERSITIES[0], UNIVERSITIES[5]]),
  ]);
  const values = first && second && [...first, ...second].every(group => group.data.every(point => point.period === start)) ? normalizeComparison(first, second) : null;
  return {
    periodStart: start, periodEnd: end, fetchedAt: now.toISOString(),
    trendAvailable: !!values && UNIVERSITIES.every(name => values[name] !== undefined),
    rows: UNIVERSITIES.map((university, i) => ({
      university, searchResults: counts[i],
      newsMonthly: news[i]?.count ?? null, blogMonthly: blog[i]?.count ?? null, daumMonthly: daum[i]?.count ?? null, youtubeMonthly: youtube[i],
      trend: values?.[university] ?? null,
      capped: { newsMonthly: !!news[i]?.capped, blogMonthly: !!blog[i]?.capped, daumMonthly: !!daum[i]?.capped },
    })),
  };
}
