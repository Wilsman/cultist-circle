-- Lets people see, edit and take back their own lab tests.
-- When the sender last changed the test.
ALTER TABLE base_value_tests ADD COLUMN edited_at TEXT;
-- The test as it was first sent, kept from the first edit on.
ALTER TABLE base_value_tests ADD COLUMN original_json TEXT;
-- Set with hidden = 1 when the sender takes a test back. A test hidden by the
-- owner has no withdrawn_at, so its sender can't bring it back.
ALTER TABLE base_value_tests ADD COLUMN withdrawn_at TEXT;

CREATE INDEX base_value_tests_discord_id
  ON base_value_tests (discord_id, created_at);
