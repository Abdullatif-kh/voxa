-- A signed report can be changed. The version that was signed before is always kept.
CREATE TABLE report_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  signed_by TEXT NOT NULL,
  signed_at INTEGER NOT NULL
);
CREATE INDEX report_versions_case ON report_versions (case_id, id);

-- When the person last changed their picture. 0 means they have none.
ALTER TABLE users ADD COLUMN photo INTEGER NOT NULL DEFAULT 0;
