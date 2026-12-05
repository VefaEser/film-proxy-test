-- MDBList account-level cooldown and soft quota tracking; reuses admin_tasks/admin_task_items.
CREATE TABLE IF NOT EXISTS mdblist_account_state (
 account_no INTEGER PRIMARY KEY CHECK(account_no BETWEEN 1 AND 3),
 cooldown_until INTEGER NOT NULL DEFAULT 0,
 daily_count INTEGER NOT NULL DEFAULT 0,
 daily_date TEXT,
 window_count INTEGER NOT NULL DEFAULT 0,
 window_started_at INTEGER NOT NULL DEFAULT 0,
 last_status TEXT,
 api_daily_limit INTEGER,
 api_daily_remaining INTEGER,
 api_daily_reset_at INTEGER,
 api_window_limit INTEGER,
 api_window_remaining INTEGER,
 retry_after_until INTEGER,
 updated_at INTEGER NOT NULL
);
