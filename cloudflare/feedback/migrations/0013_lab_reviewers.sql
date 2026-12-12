-- Lets chosen trusted testers review other people's tests on the site, and
-- records who decided each one.
ALTER TABLE base_value_testers ADD COLUMN can_review INTEGER NOT NULL DEFAULT 0;

-- The reviewer's Discord ID. Empty for decisions made with the local tool.
ALTER TABLE base_value_tests ADD COLUMN reviewed_by TEXT;
-- Empty for tests nobody had to review.
ALTER TABLE base_value_tests ADD COLUMN reviewed_at TEXT;
