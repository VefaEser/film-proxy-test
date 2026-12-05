-- Source-specific MDBList snapshots. The comprehensive account/worker migrations
-- occupy 0053 and 0054; snapshots therefore use the next migration number.
CREATE TABLE IF NOT EXISTS mdblist_source_snapshots (
  movie_id TEXT NOT NULL,
  source_field TEXT NOT NULL,
  source_name TEXT NOT NULL,
  value_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (movie_id, source_field, source_name)
);
CREATE INDEX IF NOT EXISTS idx_mdblist_snapshots_fetched
  ON mdblist_source_snapshots(fetched_at);
