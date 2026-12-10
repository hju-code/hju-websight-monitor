import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { weeklyHistory } from '../src/stats/rank-history';
import type { RankRecord } from '../src/db/file-store';
const row = (date: string, rank: number | null, status: RankRecord['schoolStatus'] = 'ok'): RankRecord => ({ id: 1, runId: 1, phrase: '입학', engine: 'naver', tab: 'web', collectedAt: date, schoolRank: rank, schoolStatus: status, source: 'live', matchedUrl: null, matchedDomain: null, resultTotal: null, requestCount: 1, providerStatus: null });
test('weekly comparison uses Seoul weeks and avoids treating missing results as rank changes', () => {
 const weeks = weeklyHistory([row('2026-12-07T00:00:00Z', 3), row('2026-12-01T00:00:00Z', 5), row('2026-11-23T00:00:00Z', null, 'error')]);
 assert.equal(weeks[0].week, '2026-12-07'); assert.equal(weeks[0].rows[0].change, 2); assert.equal(weeks[1].rows[0].change, null);
});
