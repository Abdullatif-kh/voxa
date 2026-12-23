-- One short line about what the last opinion found and where, as JSON [English, Arabic]. The lists show it.
ALTER TABLE cases ADD COLUMN finding TEXT NOT NULL DEFAULT '';
