import { test } from "node:test";
import assert from "node:assert/strict";
import { collectUniversityComparison } from "../src/collectors/university-comparison";

test("compares six schools with separate search counts and normalized trend values", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input); calls.push(url);
    if (init?.method === "POST") {
      const payload = JSON.parse(String(init.body));
      const results = payload.keywordGroups.map((g: {groupName:string}, i:number) => ({ title:g.groupName, data:[{period:"2026-09-01", ratio:i === 0 ? 50 : 100}] }));
      return Response.json({ results });
    }
    return Response.json({ total: 123 });
  };
  const out = await collectUniversityComparison({ clientId: "test", clientSecret: "test", now: new Date("2026-10-20T00:00:00Z"), fetcher });
  assert.equal(out.rows.length, 6);
  assert.ok(out.rows.every(r => r.searchResults === 123));
  assert.equal(out.rows[0].trend, 50);
  assert.ok(out.rows.slice(1).every(r => r.trend === 100));
  assert.equal(calls.length, 8);
  assert.equal(out.periodStart, "2026-09-01");
  assert.equal(out.periodEnd, "2026-09-30");
});
test("reports provider failures as unavailable rather than zero", async () => {
  const out = await collectUniversityComparison({ clientId: "x", clientSecret: "y", kakaoKey: "k", youtubeKey: "y", now: new Date("2026-10-20T00:00:00Z"), fetcher: async () => new Response("", { status: 503 }) });
  assert.ok(out.rows.every(r => r.searchResults === null && r.daumResults === null && r.youtubeResults === null && r.trend === null));
});
test("adds Daum and YouTube counts only when their keys are configured", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input); calls.push(url);
    if (init?.method === "POST") return Response.json({ results: [] });
    if (url.includes("dapi.kakao.com")) { assert.equal(new Headers(init?.headers).get("authorization"), "KakaoAK kakao-test"); return Response.json({ meta: { total_count: 456 } }); }
    if (url.includes("googleapis.com/youtube")) { assert.match(url, /maxResults=1/); return Response.json({ pageInfo: { totalResults: 789 } }); }
    return Response.json({ total: 123 });
  };
  const out = await collectUniversityComparison({ clientId: "t", clientSecret: "t", kakaoKey: "kakao-test", youtubeKey: "yt-test", now: new Date("2026-10-20T00:00:00Z"), fetcher });
  assert.ok(out.rows.every(r => r.searchResults === 123 && r.daumResults === 456 && r.youtubeResults === 789));
  assert.equal(calls.filter(u => u.includes("dapi.kakao.com")).length, 6);
  assert.equal(calls.filter(u => u.includes("googleapis.com/youtube")).length, 6);
  const none = await collectUniversityComparison({ clientId: "t", clientSecret: "t", now: new Date("2026-10-20T00:00:00Z"), fetcher });
  assert.ok(none.rows.every(r => r.daumResults === null && r.youtubeResults === null));
});
