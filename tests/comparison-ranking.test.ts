import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_COMPARISON_METRIC, rankBy, scoreRows, sortBy } from "../src/stats/comparison-ranking";

type Counts = { news: number | null; blog: number | null; daum: number | null; yt: number | null; trend: number | null; cumulative?: number | null };
const row = (university: string, c: Counts) => ({ university, searchResults: c.cumulative ?? null, newsMonthly: c.news, blogMonthly: c.blog, daumMonthly: c.daum, youtubeMonthly: c.yt, trend: c.trend });

const partial = scoreRows([
  row("A", { news: 100, blog: 10, daum: 5, yt: 1, trend: 50 }),
  row("B", { news: 300, blog: null, daum: null, yt: null, trend: null }),
  row("C", { news: 300, blog: 30, daum: 1, yt: 2, trend: 80 }),
  row("D", { news: null, blog: 20, daum: 9, yt: 3, trend: 10 }),
]);

test("ranks highest first, shares ranks on ties and skips missing values", () => {
  assert.deepEqual([...rankBy(partial, "newsMonthly")], [["A", 3], ["B", 1], ["C", 1]]);
  assert.deepEqual([...rankBy(partial, "trend")], [["A", 2], ["C", 1], ["D", 3]]);
});

test("sorts both directions and always keeps missing values last", () => {
  assert.deepEqual(sortBy(partial, "trend", "desc").map(r => r.university), ["C", "A", "D", "B"]);
  assert.deepEqual(sortBy(partial, "trend", "asc").map(r => r.university), ["D", "A", "C", "B"]);
  assert.deepEqual(sortBy(partial, "newsMonthly", "desc").map(r => r.university), ["B", "C", "A", "D"]);
});

test("overall rank averages the monthly exposure ranks with the interest rank", () => {
  const rows = scoreRows([
    row("A", { news: 10, blog: 10, daum: 10, yt: 5, trend: 50 }),
    row("C", { news: 30, blog: 30, daum: 30, yt: 1, trend: 80 }),
    row("D", { news: 20, blog: 20, daum: 20, yt: 9, trend: 10 }),
  ]);
  const byName = Object.fromEntries(rows.map(r => [r.university, r]));
  // A: news 3, blog 3, daum 3, youtube 2 → exposure 11/4; interest 2 → overall (11/4 + 2) / 2
  assert.ok(Math.abs(byName.A.exposureRank! - 11 / 4) < 1e-9);
  assert.ok(Math.abs(byName.A.overallScore! - (11 / 4 + 2) / 2) < 1e-9);
  // C: 1, 1, 1, 3 → 6/4; interest 1 → 1.25.  D: 2, 2, 2, 1 → 7/4; interest 3 → 2.375 (ties with A)
  assert.ok(Math.abs(byName.C.overallScore! - 1.25) < 1e-9);
  assert.equal(DEFAULT_COMPARISON_METRIC, "overall");
  assert.deepEqual(sortBy(rows, "overall", "desc").map(r => r.university), ["C", "A", "D"]);
  assert.deepEqual([...rankBy(rows, "overall")].sort(), [["A", 2], ["C", 1], ["D", 2]]);
});

test("cumulative counts never change the overall rank", () => {
  const base = [row("A", { news: 10, blog: 10, daum: 10, yt: 10, trend: 50 }), row("B", { news: 20, blog: 20, daum: 20, yt: 20, trend: 60 })];
  const withCumulative = [row("A", { news: 10, blog: 10, daum: 10, yt: 10, trend: 50, cumulative: 9_999_999 }), row("B", { news: 20, blog: 20, daum: 20, yt: 20, trend: 60, cumulative: 1 })];
  assert.deepEqual(scoreRows(base).map(r => r.overallScore), scoreRows(withCumulative).map(r => r.overallScore));
});

test("a metric missing for any school is dropped for all, so partial data never wins", () => {
  assert.ok(partial.every(r => r.overallScore === null));
  const noKeys = scoreRows([
    row("A", { news: 10, blog: 30, daum: null, yt: null, trend: 50 }),
    row("B", { news: 20, blog: 10, daum: null, yt: null, trend: 20 }),
  ]);
  // Without Daum/YouTube keys: A exposure (2 + 1) / 2 = 1.5, interest 1 → 1.25; B exposure 1.5, interest 2 → 1.75
  assert.deepEqual(noKeys.map(r => r.overallScore), [1.25, 1.75]);
});
