import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_COMPARISON_METRIC, rankBy, scoreRows, sortBy } from "../src/stats/comparison-ranking";

const partial = scoreRows([
  { university: "A", searchResults: 100, daumResults: 10, youtubeResults: 5, trend: 50 },
  { university: "B", searchResults: 300, daumResults: null, youtubeResults: null, trend: null },
  { university: "C", searchResults: 300, daumResults: 30, youtubeResults: 1, trend: 80 },
  { university: "D", searchResults: null, daumResults: 20, youtubeResults: 9, trend: 10 },
]);

test("ranks highest first, shares ranks on ties and skips missing values", () => {
  assert.deepEqual([...rankBy(partial, "searchResults")], [["A", 3], ["B", 1], ["C", 1]]);
  assert.deepEqual([...rankBy(partial, "trend")], [["A", 2], ["C", 1], ["D", 3]]);
});

test("sorts both directions and always keeps missing values last", () => {
  assert.deepEqual(sortBy(partial, "trend", "desc").map(r => r.university), ["C", "A", "D", "B"]);
  assert.deepEqual(sortBy(partial, "trend", "asc").map(r => r.university), ["D", "A", "C", "B"]);
  assert.deepEqual(sortBy(partial, "searchResults", "desc").map(r => r.university), ["B", "C", "A", "D"]);
});

test("overall rank averages per-site exposure ranks with the interest rank", () => {
  const rows = scoreRows([
    { university: "A", searchResults: 100, daumResults: 10, youtubeResults: 5, trend: 50 },
    { university: "C", searchResults: 300, daumResults: 30, youtubeResults: 1, trend: 80 },
    { university: "D", searchResults: 200, daumResults: 20, youtubeResults: 9, trend: 10 },
  ]);
  const byName = Object.fromEntries(rows.map(r => [r.university, r]));
  // A: naver 3, daum 3, youtube 2 → exposure 8/3; interest 2 → overall (8/3 + 2) / 2 = 7/3
  assert.ok(Math.abs(byName.A.exposureRank! - 8 / 3) < 1e-9);
  assert.ok(Math.abs(byName.A.overallScore! - 7 / 3) < 1e-9);
  // C: 1, 1, 3 → 5/3; interest 1 → 4/3.  D: 2, 2, 1 → 5/3; interest 3 → 7/3 (ties with A)
  assert.ok(Math.abs(byName.C.overallScore! - 4 / 3) < 1e-9);
  assert.equal(DEFAULT_COMPARISON_METRIC, "overall");
  assert.deepEqual(sortBy(rows, "overall", "desc").map(r => r.university), ["C", "A", "D"]);
  assert.deepEqual([...rankBy(rows, "overall")].sort(), [["A", 2], ["C", 1], ["D", 2]]);
});

test("a metric missing for any school is dropped for all, so partial data never wins", () => {
  // Only Naver is missing for D and interest for B; Daum/YouTube missing for B → only nothing complete
  // except none: every metric has a gap, so no overall score exists.
  assert.ok(partial.every(r => r.overallScore === null));
  const noKeys = scoreRows([
    { university: "A", searchResults: 100, daumResults: null, youtubeResults: null, trend: 50 },
    { university: "B", searchResults: 300, daumResults: null, youtubeResults: null, trend: 20 },
  ]);
  // Without Daum/YouTube keys the score uses Naver and interest only: A (2 + 1) / 2 = 1.5, B (1 + 2) / 2 = 1.5
  assert.deepEqual(noKeys.map(r => r.overallScore), [1.5, 1.5]);
});
