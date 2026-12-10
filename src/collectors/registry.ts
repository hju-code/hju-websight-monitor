import { DaumKakaoCollector } from "./daum";
import { GoogleSearchConsoleCollector } from "./google";
import { NaverKinDetector } from "./naver-kin";
import { NaverSearchCollector } from "./naver";
import { YOUTUBE_SCAN_DEPTH, YouTubeSearchCollector } from "./youtube";
import type {
  CollectRequest,
  CollectResult,
  Collector,
  Engine,
  Tab,
} from "./types";

const collectors: Collector[] = [
  new NaverSearchCollector(),
  new DaumKakaoCollector(),
  new GoogleSearchConsoleCollector(),
  new NaverKinDetector(),
  new YouTubeSearchCollector(),
];

export function listCollectors(): Collector[] {
  return [...collectors];
}

export function getCollector(engine: Engine, tab: Tab): Collector | undefined {
  return collectors.find((c) => c.supports(engine, tab));
}

export type RankEngine = "naver" | "daum" | "youtube" | "google";

/** The tab and scan depth each ranking engine is collected on (YouTube: one 50-result page to save quota). */
export function rankChannel(engine: RankEngine): { tab: Tab; scanDepth: number } {
  return engine === "youtube" ? { tab: "video", scanDepth: YOUTUBE_SCAN_DEPTH } : { tab: "web", scanDepth: 100 };
}

/** Convenience: collect one keyword on a ranking channel with retainRaw=none. */
export async function collectWeb(
  engine: RankEngine,
  keyword: string,
): Promise<CollectResult> {
  const { tab, scanDepth } = rankChannel(engine);
  const collector = getCollector(engine, tab);
  if (!collector) {
    return {
      ok: false,
      hits: [],
      scanned: 0,
      status: "unsupported",
      errorMessage: `No collector for ${engine}/${tab}`,
      meta: {
        requestCount: 0,
        provider: "registry",
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  const req: CollectRequest = {
    keyword,
    engine,
    tab,
    device: "desktop",
    scanDepth,
    retainRaw: "none",
  };
  return collector.collect(req);
}
