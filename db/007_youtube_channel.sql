-- YouTube video search as a ranking channel (engine 'youtube', tab 'video').
-- Safe to run more than once.
ALTER TABLE websight.channels DROP CONSTRAINT IF EXISTS channels_engine_check;
ALTER TABLE websight.channels ADD CONSTRAINT channels_engine_check
  CHECK (engine IN ('naver', 'daum', 'google', 'youtube'));

ALTER TABLE websight.channels DROP CONSTRAINT IF EXISTS channels_tab_check;
ALTER TABLE websight.channels ADD CONSTRAINT channels_tab_check
  CHECK (tab IN ('web', 'news', 'blog', 'cafe', 'kin', 'video'));

INSERT INTO websight.channels (engine, tab, device, is_enabled)
VALUES ('youtube', 'video', 'desktop', true)
ON CONFLICT (engine, tab, device) DO NOTHING;
