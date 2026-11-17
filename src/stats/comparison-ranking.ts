import type { ComparisonRow, MonthlyMetric } from "../collectors/university-comparison";

export type CountMetric = MonthlyMetric;
/** searchResults (cumulative Naver web documents) can be sorted but never enters the overall rank. */
export type ComparisonMetric = "overall" | "trend" | CountMetric | "searchResults";
export const COUNT_METRICS: readonly CountMetric[] = ["newsMonthly", "blogMonthly", "daumMonthly", "youtubeMonthly"];
/** The comparison table opens sorted by the overall rank. */
export const DEFAULT_COMPARISON_METRIC: ComparisonMetric = "overall";

export type RankableRow = ComparisonRow;
/** exposureRank: mean of the monthly count ranks. overallScore: mean of exposureRank and the interest rank (lower is better). */
export interface ScoredRow extends RankableRow { exposureRank: number | null; overallScore: number | null }

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** Competition ranking (1, 2, 2, 4) of values where higher is better; null values get no rank. */
function competitionRanks<T>(rows: readonly T[], key: (row: T) => string, value: (row: T) => number | null): Map<string, number> {
  const values = rows.map(value).filter((v): v is number => v !== null);
  return new Map(rows.flatMap(r => {
    const v = value(r);
    return v === null ? [] : [[key(r), values.filter(x => x > v).length + 1] as const];
  }));
}

/**
 * Overall rank for the evaluation month = half search exposure (average rank of new Naver news, Naver blog,
 * Daum web and YouTube items in that month, so no one site's scale dominates) and half search interest
 * (DataLab rank for the same month, which reflects real search demand).
 * A metric missing for any school is left out for every school, so schools are always compared on the same inputs.
 */
export function scoreRows(rows: readonly RankableRow[]): ScoredRow[] {
  const byName = (r: RankableRow) => r.university;
  const complete = (metric: CountMetric | "trend") => rows.length > 0 && rows.every(r => r[metric] !== null);
  const countRanks = COUNT_METRICS.filter(complete).map(m => competitionRanks(rows, byName, r => r[m]));
  const trendRanks = complete("trend") ? competitionRanks(rows, byName, r => r.trend) : new Map<string, number>();
  return rows.map(r => {
    const exposureRank = mean(countRanks.flatMap(ranks => ranks.get(r.university) ?? []));
    const interestRank = trendRanks.get(r.university) ?? null;
    const overallScore = mean([exposureRank, interestRank].filter((v): v is number => v !== null));
    return { ...r, exposureRank, overallScore };
  });
}

/** Value where higher is better, for any metric; the overall score is negated because lower ranks are better. */
function metricValue(row: ScoredRow, metric: ComparisonMetric): number | null {
  // Rounded so equal averages reached by different sums (e.g. (8/3 + 2) / 2 and (5/3 + 3) / 2) tie exactly.
  if (metric === "overall") return row.overallScore === null ? null : -Math.round(row.overallScore * 1e6) / 1e6;
  return row[metric];
}

export function rankBy(rows: readonly ScoredRow[], metric: ComparisonMetric): Map<string, number> {
  return competitionRanks(rows, r => r.university, r => metricValue(r, metric));
}

/** Sorts best-first ("desc") or worst-first ("asc"); missing values always go last, ties keep the original order. */
export function sortBy(rows: readonly ScoredRow[], metric: ComparisonMetric, direction: "desc" | "asc"): ScoredRow[] {
  return [...rows].sort((a, b) => {
    const x = metricValue(a, metric); const y = metricValue(b, metric);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return direction === "desc" ? y - x : x - y;
  });
}
