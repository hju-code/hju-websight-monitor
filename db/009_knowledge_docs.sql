-- Knowledge documents (PDF text, page sections, embeddings, images) get one row each instead of living
-- inside the single websight.app_state row, so routine saves no longer rewrite every document.
CREATE TABLE IF NOT EXISTS websight.knowledge_docs (
  id TEXT PRIMARY KEY,
  seq BIGSERIAL NOT NULL, -- insert order; lists show the highest (newest) first
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS knowledge_docs_seq_idx ON websight.knowledge_docs (seq DESC);

-- Move existing entries (stored newest first), oldest inserted first so order is kept, then empty the
-- old array. Safe to run twice.
INSERT INTO websight.knowledge_docs (id, data)
SELECT t.e->>'id', t.e
FROM websight.app_state s
CROSS JOIN LATERAL jsonb_array_elements(s.data->'knowledge') WITH ORDINALITY AS t(e, pos)
WHERE s.id = 1 AND jsonb_typeof(s.data->'knowledge') = 'array' AND t.e->>'id' IS NOT NULL
ORDER BY t.pos DESC
ON CONFLICT (id) DO NOTHING;

UPDATE websight.app_state SET data = jsonb_set(data, '{knowledge}', '[]'::jsonb)
WHERE id = 1 AND jsonb_typeof(data->'knowledge') = 'array' AND jsonb_array_length(data->'knowledge') > 0;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'websight_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON websight.knowledge_docs TO websight_app;
    GRANT USAGE, SELECT ON SEQUENCE websight.knowledge_docs_seq_seq TO websight_app;
  END IF;
END $$;
