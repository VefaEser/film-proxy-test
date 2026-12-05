-- Cross-invocation account worker concurrency leases. The existing admin task queue remains authoritative.
CREATE TABLE IF NOT EXISTS mdblist_worker_leases (
  worker_id TEXT PRIMARY KEY,
  account_no INTEGER NOT NULL CHECK(account_no BETWEEN 1 AND 3),
  lease_until INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mdblist_worker_leases_account
  ON mdblist_worker_leases(account_no, lease_until);
