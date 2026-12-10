import type { RankRecord } from "../db/file-store";

export function weekStart(date: string): string {
  const d = new Date(new Date(date).getTime() + 9 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function weeklyHistory(records: RankRecord[]) {
  const weeks = new Map<string, Map<string, RankRecord>>();
  for (const row of records.filter(r => r.source === "live").sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))) {
    const week = weekStart(row.collectedAt);
    const rows = weeks.get(week) ?? new Map<string, RankRecord>();
    const key = JSON.stringify([row.phrase, row.engine, row.tab]);
    if (!rows.has(key)) rows.set(key, row);
    weeks.set(week, rows);
  }
  return [...weeks.keys()].sort().reverse().map(week => {
    const previous = new Date(`${week}T00:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 7);
    const earlier = weeks.get(previous.toISOString().slice(0, 10));
    return { week, rows: [...weeks.get(week)!.entries()].map(([key, row]) => {
      const prev = earlier?.get(key);
      const change = row.schoolStatus === "ok" && prev?.schoolStatus === "ok" && row.schoolRank != null && prev.schoolRank != null ? prev.schoolRank - row.schoolRank : null;
      return { ...row, previousRank: prev?.schoolStatus === "ok" ? prev.schoolRank : null, change };
    }) };
  });
}
