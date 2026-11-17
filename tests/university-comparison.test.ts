import { test } from "node:test";
import assert from "node:assert/strict";
import { collectUniversityComparison, countInPeriod, previousMonth } from "../src/collectors/university-comparison";

const NOW = new Date("2026-10-20T00:00:00Z"); // evaluation month: 2026-09

test("evaluates the previous calendar month in Korean time", () => {
  assert.deepEqual(previousMonth(NOW), { start: "2026-09-01", end: "2026-09-30" });
  // 2026-11-30 16:00 UTC is already 12-01 in Korea → November
  assert.deepEqual(previousMonth(new Date("2026-11-30T16:00:00Z")), { start: "2026-11-01", end: "2026-11-30" });
});

test("counts only items dated inside the period and stops once the list passes the start", async () => {
  const pages = [["2026-10-02", "2026-09-30", "2026-09-15"], ["2026-09-01", "2026-08-31", "2026-08-30"], ["2026-08-01"]];
  let requested = 0;
  const out = await countInPeriod(async p => { requested++; return { dates: pages[p], last: p === pages.length - 1 }; }, 10, "2026-09-01", "2026-09-30");
  assert.deepEqual(out, { count: 3, capped: false });
  assert.equal(requested, 2);
  const capped = await countInPeriod(async () => ({ dates: ["2026-09-10", "2026-09-09"], last: false }), 3, "2026-09-01", "2026-09-30");
  assert.deepEqual(capped, { count: 6, capped: true });
  assert.equal(await countInPeriod(async () => null, 3, "2026-09-01", "2026-09-30"), null);
});

test("collects monthly news, blog, Daum and YouTube counts plus the cumulative reference", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input)); calls.push(url.toString());
    if (init?.method === "POST") {
      const payload = JSON.parse(String(init.body));
      return Response.json({ results: payload.keywordGroups.map((g: { groupName: string }, i: number) => ({ title: g.groupName, data: [{ period: "2026-09-01", ratio: i === 0 ? 50 : 100 }] })) });
    }
    if (url.pathname.endsWith("/news") || url.pathname.endsWith("news.json")) {
      assert.equal(url.searchParams.get("sort"), "date");
      return Response.json({ items: [{ pubDate: "Fri, 02 Oct 2026 09:00:00 +0900" }, { pubDate: "Wed, 30 Sep 2026 23:30:00 +0900" }, { pubDate: "Mon, 31 Aug 2026 10:00:00 +0900" }] });
    }
    if (url.pathname.endsWith("/blog") || url.pathname.endsWith("blog.json")) return Response.json({ items: [{ postdate: "20260915" }, { postdate: "20260901" }, { postdate: "20260831" }] });
    if (url.hostname === "dapi.kakao.com") {
      assert.equal(new Headers(init?.headers).get("authorization"), "KakaoAK kakao-test");
      assert.equal(url.searchParams.get("sort"), "recency");
      return Response.json({ meta: { is_end: true }, documents: [{ datetime: "2026-09-20T10:00:00.000+09:00" }, { datetime: "2026-10-01T00:10:00.000+09:00" }] });
    }
    if (url.hostname === "www.googleapis.com") {
      assert.equal(url.searchParams.get("publishedAfter"), "2026-08-31T15:00:00.000Z");
      assert.equal(url.searchParams.get("publishedBefore"), "2026-09-30T15:00:00.000Z");
      return Response.json({ pageInfo: { totalResults: 7 } });
    }
    return Response.json({ total: 123 });
  };
  const out = await collectUniversityComparison({ clientId: "t", clientSecret: "t", kakaoKey: "kakao-test", youtubeKey: "yt-test", now: NOW, fetcher });
  assert.equal(out.rows.length, 6);
  assert.ok(out.rows.every(r => r.searchResults === 123 && r.newsMonthly === 1 && r.blogMonthly === 2 && r.daumMonthly === 1 && r.youtubeMonthly === 7));
  assert.equal(out.rows[0].trend, 50);
  assert.equal(out.periodStart, "2026-09-01"); assert.equal(out.periodEnd, "2026-09-30");
  assert.equal(calls.filter(u => u.includes("dapi.kakao.com")).length, 6);
  const none = await collectUniversityComparison({ clientId: "t", clientSecret: "t", now: NOW, fetcher });
  assert.ok(none.rows.every(r => r.daumMonthly === null && r.youtubeMonthly === null));
});

test("reports provider failures as unavailable rather than zero", async () => {
  const out = await collectUniversityComparison({ clientId: "x", clientSecret: "y", kakaoKey: "k", youtubeKey: "y", now: NOW, fetcher: async () => new Response("", { status: 503 }) });
  assert.ok(out.rows.every(r => r.searchResults === null && r.newsMonthly === null && r.blogMonthly === null && r.daumMonthly === null && r.youtubeMonthly === null && r.trend === null));
});
