-- Opens the Base Value Lab to everyone. Tests sent with a trusted tester's
-- code are approved straight away; all others wait for review and are never
-- served. New rows are pending unless the writer says otherwise.
CREATE TABLE base_value_testers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  -- SHA-256 of the lower-cased code. The code itself is never stored.
  code_hash TEXT NOT NULL UNIQUE,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

ALTER TABLE base_value_tests ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
  CHECK (status IN ('pending', 'approved', 'rejected'));
-- Set when a trusted tester sent the test.
ALTER TABLE base_value_tests ADD COLUMN tester_id TEXT;
-- SHA-256 of a random id kept in the sender's browser, to group one person's
-- tests during review.
ALTER TABLE base_value_tests ADD COLUMN client_hash TEXT;

-- Everything sent before this came from the owner or a known tester.
UPDATE base_value_tests SET status = 'approved';

CREATE INDEX base_value_tests_status ON base_value_tests (status, created_at);
