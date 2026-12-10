-- Permanent, derived weekly results; no search-result titles, snippets or URLs.
CREATE TABLE IF NOT EXISTS websight.rank_weekly_history (
  run_id BIGINT NOT NULL REFERENCES websight.runs(id),
  keyword_id BIGINT NOT NULL REFERENCES websight.keywords(id),
  channel_id BIGINT NOT NULL REFERENCES websight.channels(id),
  collected_at TIMESTAMPTZ NOT NULL,
  school_rank INT,
  school_status TEXT NOT NULL CHECK (school_status IN ('ok', 'not_found', 'error', 'skipped')),
  result_total BIGINT,
  PRIMARY KEY (run_id, keyword_id, channel_id)
);
CREATE INDEX IF NOT EXISTS rank_weekly_history_time_idx ON websight.rank_weekly_history (collected_at DESC);

-- Recover scheduled snapshots that still exist. Already deleted records cannot be restored.
INSERT INTO websight.rank_weekly_history (run_id, keyword_id, channel_id, collected_at, school_rank, school_status, result_total)
SELECT s.run_id, s.keyword_id, s.channel_id, s.collected_at, s.school_rank, s.school_status, s.result_total
FROM websight.rank_snapshots s JOIN websight.runs r ON r.id = s.run_id
WHERE r.triggered_by = 'schedule'
ON CONFLICT (run_id, keyword_id, channel_id) DO NOTHING;
