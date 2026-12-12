-- Discord login for the Base Value Lab. A test now belongs to a Discord
-- account, and a trusted tester can be an account instead of a private code.
CREATE TABLE lab_users (
  discord_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  display_name TEXT,
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL
);

CREATE TABLE lab_sessions (
  -- SHA-256 of the random token in the browser's cookie.
  token_hash TEXT PRIMARY KEY,
  discord_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX lab_sessions_expires_at ON lab_sessions (expires_at);

-- SQLite can't drop NOT NULL from code_hash, so rebuild the table.
CREATE TABLE base_value_testers_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  -- SHA-256 of the lower-cased code, for testers who were given one.
  code_hash TEXT UNIQUE,
  discord_id TEXT UNIQUE,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
INSERT INTO base_value_testers_new (id, name, code_hash, revoked, created_at)
  SELECT id, name, code_hash, revoked, created_at FROM base_value_testers;
DROP TABLE base_value_testers;
ALTER TABLE base_value_testers_new RENAME TO base_value_testers;

-- The account that sent the test. Replaces client_hash for new tests.
ALTER TABLE base_value_tests ADD COLUMN discord_id TEXT;
