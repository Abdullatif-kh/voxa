-- Every row that belongs to a hospital carries hospital_id, and every query filters by it.

CREATE TABLE hospitals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hospital', 'individual')),
  plan TEXT NOT NULL DEFAULT 'solo' CHECK (plan IN ('solo', 'clinic', 'hospital')),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER
);
CREATE INDEX hospitals_expiry ON hospitals (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL REFERENCES hospitals (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'doctor')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended')),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER
);
CREATE INDEX users_hospital ON users (hospital_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- One live code per person and purpose.
CREATE TABLE codes (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, purpose)
);

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  hospital_id TEXT NOT NULL REFERENCES hospitals (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'doctor')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX invites_hospital ON invites (hospital_id);

CREATE TABLE models (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL REFERENCES hospitals (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  task TEXT NOT NULL CHECK (task IN ('brain_mri', 'ct', 'mammogram', 'lumbar_mri', 'mri', 'xray')),
  base_url TEXT NOT NULL,
  key_encrypted TEXT NOT NULL,
  roles TEXT NOT NULL,     -- JSON array
  required TEXT NOT NULL,  -- JSON array
  variants TEXT NOT NULL,  -- JSON array of { id, name, description }
  checked_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX models_hospital ON models (hospital_id);

-- A patient is known by a file number or code. There is no name column on purpose.
CREATE TABLE patients (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL REFERENCES hospitals (id) ON DELETE CASCADE,
  code TEXT NOT NULL COLLATE NOCASE,
  external_id TEXT,        -- for a later link to the hospital's own system
  created_at INTEGER NOT NULL,
  UNIQUE (hospital_id, code)
);

CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL REFERENCES hospitals (id) ON DELETE CASCADE,
  doctor_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_id TEXT REFERENCES patients (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  task TEXT NOT NULL CHECK (task IN ('brain_mri', 'ct', 'mammogram', 'lumbar_mri', 'mri', 'xray')),
  sample TEXT,             -- key of an open sample scan, or NULL for an upload
  marks TEXT NOT NULL DEFAULT '[]', -- JSON array of the doctor's measurements
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX cases_doctor ON cases (doctor_id, updated_at DESC);
CREATE INDEX cases_patient ON cases (patient_id, created_at DESC);
CREATE INDEX cases_hospital ON cases (hospital_id, created_at);

CREATE TABLE files (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  UNIQUE (case_id, role)
);

CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
  model_id TEXT,           -- NULL for a recorded sample result
  model_name TEXT NOT NULL,
  variant TEXT NOT NULL,
  variant_name TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('live', 'recorded')),
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed')),
  result_url TEXT,         -- R2 key, or a public path for recorded results
  error TEXT,
  callback_hash TEXT,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX runs_case ON runs (case_id, created_at);

-- The doctor's answer to one run.
CREATE TABLE opinions (
  run_id TEXT PRIMARY KEY REFERENCES runs (id) ON DELETE CASCADE,
  doctor_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  verdict TEXT NOT NULL CHECK (verdict IN ('agree', 'partly', 'disagree')),
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE reports (
  case_id TEXT PRIMARY KEY REFERENCES cases (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  signed_by TEXT,
  signed_at INTEGER
);

CREATE TABLE activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hospital_id TEXT NOT NULL REFERENCES hospitals (id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX activity_hospital ON activity (hospital_id, id DESC);

-- Counts sign-in and code attempts, so guessing is slow.
CREATE TABLE limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  resets_at INTEGER NOT NULL
);
