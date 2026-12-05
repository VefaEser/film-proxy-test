-- Explicit schema/version marker for source snapshot payloads.
-- Existing rows are assigned version 1 without rewriting their stored values.
ALTER TABLE mdblist_source_snapshots
  ADD COLUMN data_version INTEGER NOT NULL DEFAULT 1;
