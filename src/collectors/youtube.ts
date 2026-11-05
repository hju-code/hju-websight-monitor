import type { CollectRequest, CollectResult, Collector, OrganicHit } from "./types";

/**
 * YouTube Data API v3 — search.list (type=video), one page of up to 50 results.
 * Each call costs 100 quota units, so one page per keyword keeps weekly and manual runs well inside the default quota.
 *
 * Env: YOUTUBE_API_KEY
 */
const YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";
export const YOUTUBE_SCAN_DEPTH = 50;

interface YouTubeSearchResponse {
  pageInfo?: { totalResults?: number };
  items?: { id?: { videoId?: string }; snippet?: { title?: string; description?: string; channelTitle?: string; publishedAt?: string } }[];
  error?: { code?: number; message?: string; errors?: { reason?: string }[] };
}

export class YouTubeSearchCollector implements Collector {
  readonly id = "youtube-data-api";
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  supports(engine: CollectRequest["engine"], tab: CollectRequest["tab"]): boolean {
    return engine === "youtube" && tab === "video";
  }

  async collect(req: CollectRequest): Promise<CollectResult> {
    const fetchedAt = new Date().toISOString();
    const meta = (requestCount: number) => ({ requestCount, provider: "youtube-data-api", fetchedAt });
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    if (!apiKey) return { ok: false, hits: [], scanned: 0, status: "error", errorMessage: "YOUTUBE_API_KEY is not configured", meta: meta(0) };

    const url = new URL(YOUTUBE_SEARCH_URL);
    url.searchParams.set("part", "snippet");
    url.searchParams.set("type", "video");
    url.searchParams.set("q", req.keyword);
    url.searchParams.set("maxResults", String(Math.min(Math.max(req.scanDepth, 1), YOUTUBE_SCAN_DEPTH)));
    url.searchParams.set("regionCode", "KR");
    url.searchParams.set("relevanceLanguage", "ko");
    url.searchParams.set("key", apiKey);
    try {
      const res = await this.fetcher(url.toString(), { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const body = (await res.json()) as YouTubeSearchResponse;
      if (!res.ok) {
        const reason = body.error?.errors?.[0]?.reason;
        const quota = res.status === 403 && (reason === "quotaExceeded" || reason === "dailyLimitExceeded");
        return { ok: false, hits: [], scanned: 0, status: quota ? "quota" : "error", errorMessage: `YouTube HTTP ${res.status}${reason ? ` ${reason}` : ""}`, meta: meta(1) };
      }
      // Channel name and description are used only for in-memory school matching, never stored.
      const hits: OrganicHit[] = (body.items ?? []).flatMap((item, i) => item.id?.videoId ? [{
        rank: i + 1,
        url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
        title: item.snippet?.title ?? "",
        snippet: `${item.snippet?.channelTitle ?? ""} ${item.snippet?.description ?? ""}`.trim(),
        publishedAt: item.snippet?.publishedAt,
      }] : []);
      const total = body.pageInfo?.totalResults;
      return { ok: true, hits, scanned: hits.length, resultTotal: typeof total === "number" && Number.isSafeInteger(total) && total >= 0 ? total : null, status: "ok", meta: meta(1) };
    } catch (error) {
      return { ok: false, hits: [], scanned: 0, status: "error", errorMessage: error instanceof Error ? error.message : "YouTube request failed", meta: meta(1) };
    }
  }
}
