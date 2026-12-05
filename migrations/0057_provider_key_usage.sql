-- Shared TMDB/OMDb key usage and cooldown state across all Vercel instances.
-- API secrets are never stored; key_index refers to the configured environment-variable order.
CREATE TABLE IF NOT EXISTS provider_key_usage (
  provider TEXT NOT NULL CHECK (provider IN ('tmdb', 'omdb')),
  key_index INTEGER NOT NULL CHECK (key_index > 0),
  minute_bucket INTEGER NOT NULL DEFAULT 0,
  minute_count INTEGER NOT NULL DEFAULT 0,
  day_utc TEXT NOT NULL DEFAULT '',
  day_count INTEGER NOT NULL DEFAULT 0,
  cooldown_until INTEGER NOT NULL DEFAULT 0,
  last_status INTEGER,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, key_index)
);
CREATE INDEX IF NOT EXISTS idx_provider_key_usage_cooldown
  ON provider_key_usage(provider, cooldown_until);

-- Global round-robin cursor so different Vercel instances distribute requests across the same key pool.
CREATE TABLE IF NOT EXISTS provider_key_rotation (
  provider TEXT PRIMARY KEY CHECK (provider IN ('tmdb', 'omdb')),
  last_index INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
