-- Filter verdicts: kararın üretildiği filtre ve taksonomi sürümlerini sakla.
-- Eski kayıtlar bilinçli olarak NULL kalır; geçmiş sürüm tahmin edilmez.
ALTER TABLE filter_verdicts ADD COLUMN schema_version INTEGER;
ALTER TABLE filter_verdicts ADD COLUMN taxonomy_version TEXT;
CREATE INDEX IF NOT EXISTS idx_filter_verdicts_versions
  ON filter_verdicts(schema_version, taxonomy_version, created_at);

-- Arama bazlı cache hit/miss telemetrisi; son 24 saatlik teşhis için tutulur.
CREATE TABLE IF NOT EXISTS filter_cache_stats (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  taxonomy_version TEXT NOT NULL,
  input_movies INTEGER NOT NULL DEFAULT 0,
  cache_hits INTEGER NOT NULL DEFAULT 0,
  cache_misses INTEGER NOT NULL DEFAULT 0,
  expired_or_unknown INTEGER NOT NULL DEFAULT 0,
  force_refresh INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_filter_cache_stats_created
  ON filter_cache_stats(created_at);
