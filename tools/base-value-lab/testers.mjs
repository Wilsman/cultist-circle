#!/usr/bin/env bun
/**
 * Trusted Base Value Lab testers. Their tests count straight away; everyone
 * else's wait for review. `bun run lab:review` also has a button to trust the
 * sender of a test.
 *
 * Usage (add --local for the local D1 database, --remote for the live one):
 *   bun run lab:testers -- list --remote
 *   bun run lab:testers -- add "Name" their.discord.name --remote
 *   bun run lab:testers -- reviewer "Name" --remote [--off]
 *   bun run lab:testers -- revoke "Name" --remote [--hide-tests]
 *
 * add trusts a Discord account, under the name shown on their tests. Their
 * Discord name works once they have logged in on the site, their user ID (the
 * long number) always does. Use it again to bring back someone you revoked, or
 * when they change account.
 * reviewer lets them approve and reject other people's tests on the site's
 * Review page. --off takes that away again.
 * --hide-tests takes every test linked to the tester out of the results.
 */

import { randomUUID } from "node:crypto";
import { hasFlag, queryD1, sqlValue } from "../lib/local-d1.mjs";

const [command, name] = process.argv.slice(2);
const useLocal = hasFlag("--local");
if (useLocal === hasFlag("--remote")) {
  console.error("Pass either --local or --remote.");
  process.exit(1);
}
const query = (text) => queryD1(text, { useLocal });

function fail(message) {
  console.error(message);
  process.exit(1);
}

function list() {
  const rows = query(
    `SELECT t.name, t.revoked, t.created_at, t.discord_id, t.can_review,
            (SELECT COUNT(*) FROM base_value_tests b
             WHERE b.tester_id = t.id AND b.status = 'approved' AND b.hidden = 0) AS tests
     FROM base_value_testers t ORDER BY t.created_at`,
  );
  if (!rows.length) console.log("No trusted testers yet.");
  for (const r of rows)
    console.log(
      `  ${r.name}: ${r.tests} test${r.tests === 1 ? "" : "s"} counted, added ${r.created_at.slice(0, 10)}${r.discord_id ? "" : ", no Discord account"}${r.can_review ? ", can review" : ""}${r.revoked ? ", REVOKED" : ""}`,
    );
}

/** The account's ID, from the ID itself or the unique Discord name. */
function findAccount(account) {
  if (/^[0-9]{15,22}$/.test(account)) return account;
  if (!account || account.startsWith("--"))
    fail("Give their Discord name, or the long number from Copy User ID.");
  const found = query(
    `SELECT discord_id FROM lab_users WHERE username = ${sqlValue(account)}`,
  );
  if (found.length !== 1)
    fail(`${account} has not logged in on the site. Use their user ID.`);
  return found[0].discord_id;
}

function add() {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 40) fail("Use a name of 1-40 characters.");
  const discordId = findAccount(process.argv[4] ?? "");
  const [other] = query(
    `SELECT name FROM base_value_testers
     WHERE discord_id = ${sqlValue(discordId)} AND name != ${sqlValue(trimmed)}`,
  );
  if (other) fail(`That account is already on the list as ${other.name}.`);
  // Reviewing was allowed for the old account, so a new one starts without it.
  query(
    `INSERT INTO base_value_testers (id, name, discord_id, created_at)
     VALUES (${sqlValue(randomUUID())}, ${sqlValue(trimmed)}, ${sqlValue(discordId)}, ${sqlValue(new Date().toISOString())})
     ON CONFLICT(name) DO UPDATE SET
       discord_id = excluded.discord_id,
       revoked = 0,
       can_review = CASE WHEN discord_id IS excluded.discord_id THEN can_review ELSE 0 END`,
  );
  query(
    `UPDATE base_value_tests SET tester_id =
       (SELECT id FROM base_value_testers WHERE discord_id = ${sqlValue(discordId)})
     WHERE discord_id = ${sqlValue(discordId)}`,
  );
  // Tests from before Discord login only name the tester. Adding the account
  // shows them on that person's My tests page.
  query(
    `UPDATE base_value_tests SET discord_id = ${sqlValue(discordId)}
     WHERE discord_id IS NULL AND tester_id =
       (SELECT id FROM base_value_testers WHERE discord_id = ${sqlValue(discordId)})`,
  );
  console.log(`${trimmed} is trusted. Their new tests count straight away.`);
}

function reviewer() {
  const [tester] = query(
    `SELECT id, name, discord_id, revoked FROM base_value_testers WHERE name = ${sqlValue(name.trim())}`,
  );
  if (!tester) fail(`No tester called ${name}.`);
  const on = !hasFlag("--off");
  if (on && (tester.revoked || !tester.discord_id))
    fail(`${tester.name} is not trusted. Use add first.`);
  query(
    `UPDATE base_value_testers SET can_review = ${on ? 1 : 0} WHERE id = ${sqlValue(tester.id)}`,
  );
  console.log(
    `${tester.name} ${on ? "can now" : "can no longer"} review tests.`,
  );
}

function revoke() {
  const [tester] = query(
    `SELECT id, name FROM base_value_testers WHERE name = ${sqlValue(name.trim())}`,
  );
  if (!tester) fail(`No tester called ${name}.`);
  query(
    `UPDATE base_value_testers SET revoked = 1, can_review = 0 WHERE id = ${sqlValue(tester.id)}`,
  );
  console.log(`${tester.name} is no longer trusted. New tests need review.`);
  if (hasFlag("--hide-tests")) {
    const hidden = query(
      // Without withdrawn_at, they can't put back a test they undid before.
      `UPDATE base_value_tests SET hidden = 1, withdrawn_at = NULL
       WHERE tester_id = ${sqlValue(tester.id)}
         AND (hidden = 0 OR withdrawn_at IS NOT NULL) RETURNING id`,
    );
    console.log(`Hid ${hidden.length} of their tests from the results.`);
  }
}

const named = name && !name.startsWith("--");
if (command === "list") list();
else if (command === "add" && named) add();
else if (command === "reviewer" && named) reviewer();
else if (command === "revoke" && named) revoke();
else
  fail(
    'Usage: testers.mjs list | add "Name" <Discord name or user ID> | reviewer "Name" [--off] | revoke "Name" [--hide-tests], with --local or --remote',
  );
