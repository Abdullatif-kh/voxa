-- Each hospital decides how its health files are known: by number only, or by name as well.
ALTER TABLE hospitals ADD COLUMN files_by TEXT NOT NULL DEFAULT 'number' CHECK (files_by IN ('number', 'name'));
-- Set by the site owner. Nobody in a paused hospital can sign in.
ALTER TABLE hospitals ADD COLUMN paused_at INTEGER;
-- Empty when the hospital works with numbers only.
ALTER TABLE patients ADD COLUMN name TEXT NOT NULL DEFAULT '';

-- What the model was made for, as JSON { body, max_slice_mm }. It decides which model is recommended.
ALTER TABLE models ADD COLUMN fits TEXT NOT NULL DEFAULT '{}';
-- What the uploaded files said about the scan.
ALTER TABLE cases ADD COLUMN body TEXT NOT NULL DEFAULT '';
ALTER TABLE cases ADD COLUMN slice_mm REAL;

-- The site owner signs in with Google, apart from every hospital account.
CREATE TABLE owner_sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
