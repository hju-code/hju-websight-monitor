import { test } from "node:test";
import assert from "node:assert/strict";
import { YouTubeSearchCollector } from "../src/collectors/youtube";
import { matchSchool } from "../src/matcher/school";

const request = { keyword: "혜전대학교", engine: "youtube" as const, tab: "video" as const, scanDepth: 50 };
const json = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test("maps video results to ranked hits and finds the school by channel or title", async () => {
  process.env.YOUTUBE_API_KEY = "test-key";
  let requested = "";
  const fetcher = (async (url: string) => { requested = url; return new Response(JSON.stringify({ pageInfo: { totalResults: 1234 }, items: [
    { id: { videoId: "a1" }, snippet: { title: "대학 탐방", channelTitle: "다른 채널", description: "" } },
    { id: {}, snippet: { title: "재생목록" } },
    { id: { videoId: "b2" }, snippet: { title: "캠퍼스 투어", channelTitle: "혜전대학교 공식", description: "" } },
  ] }), { status: 200 }); }) as unknown as typeof fetch;
  const result = await new YouTubeSearchCollector(fetcher).collect(request);
  assert.equal(result.ok, true);
  assert.equal(result.resultTotal, 1234);
  assert.deepEqual(result.hits.map(h => [h.rank, h.url]), [[1, "https://www.youtube.com/watch?v=a1"], [3, "https://www.youtube.com/watch?v=b2"]]);
  assert.match(requested, /type=video/); assert.match(requested, /maxResults=50/);
  const match = matchSchool(result.hits);
  assert.equal(match.schoolRank, 3);
});

test("reports quota and missing key without throwing", async () => {
  process.env.YOUTUBE_API_KEY = "test-key";
  const quota = await new YouTubeSearchCollector(json(403, { error: { errors: [{ reason: "quotaExceeded" }] } })).collect(request);
  assert.equal(quota.ok, false); assert.equal(quota.status, "quota");
  delete process.env.YOUTUBE_API_KEY;
  const missing = await new YouTubeSearchCollector(json(200, {})).collect(request);
  assert.equal(missing.ok, false); assert.equal(missing.meta.requestCount, 0);
});
