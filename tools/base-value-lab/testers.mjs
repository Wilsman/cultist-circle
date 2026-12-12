#!/usr/bin/env bun
/**
 * Trusted Base Value Lab testers. Their tests count straight away; everyone
 * else's wait for `bun run lab:review`, which also has a button to trust
 * someone's Discord account. Codes are the older way and still work.
 *
 * Usage (add --local for the local D1 database, --remote for the live one):
 *   bun run lab:testers -- list --remote
 *   bun run lab:testers -- add "Name" --remote
 *   bun run lab:testers -- link "Name" 123456789012345678 --remote
 *   bun run lab:testers -- link "Name" their.discord.name --remote
 *   bun run lab:testers -- reviewer "Name" --remote [--off]
 *   bun run lab:testers -- add "Name" --claim "Old name" --remote
 *   bun run lab:testers -- add "Name" --code "words-you-pick" --remote
 *   bun run lab:testers -- revoke "Name" --remote [--hide-tests]
 *
 * The code is printed once and only its hash is stored, so send it to the
 * tester privately. Lost it? Revoke, then add them again.
 * link ties a tester to their Discord account, so they can log in instead of
 * using the code. Sending one test with both does the same. Their Discord name
 * works once they have logged in on the site, their user ID always does.
 * reviewer lets them approve and reject other people's tests on the site's
 * Review page. --off takes that away again.
 * --claim links approved tests from before codes existed, by the name on them.
 * --code sets your own code (8-64 characters) instead of a random one. Capitals
 * don't matter. Use a different one for each tester and keep it out of git.
 * --hide-tests takes every test linked to the tester out of the results.
 */

import { createHash, randomInt, randomUUID } from "node:crypto";
import { argValue, hasFlag, queryD1, sqlValue } from "../lib/local-d1.mjs";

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

// No 0/O or 1/I/L, so it survives being read out or typed by hand.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCode = () =>
  Array.from({ length: 4 }, () =>
    Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(
      "",
    ),
  ).join("-");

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
      `  ${r.name}: ${r.tests} test${r.tests === 1 ? "" : "s"} counted, added ${r.created_at.slice(0, 10)}${r.discord_id ? ", logs in with Discord" : ", uses a code"}${r.can_review ? ", can review" : ""}${r.revoked ? ", REVOKED" : ""}`,
    );
}

function add() {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 40) fail("Use a name of 1-40 characters.");
  const [taken] = query(
    `SELECT id, revoked FROM base_value_testers WHERE name = ${sqlValue(trimmed)}`,
  );
  if (taken && !taken.revoked)
    fail(`${trimmed} already has a code. Revoke it first.`);

  const chosen = hasFlag("--code") ? (argValue("--code") ?? "").trim() : null;
  if (
    chosen !== null &&
    (!/^[ -~]{8,64}$/.test(chosen) || chosen.startsWith("--"))
  )
    fail("--code needs 8-64 plain characters.");

  const code = chosen ?? newCode();
  const hash = createHash("sha256").update(code.toLowerCase()).digest("hex");
  const id = taken?.id ?? randomUUID();
  query(
    taken
      ? `UPDATE base_value_testers SET code_hash = '${hash}', revoked = 0 WHERE id = ${sqlValue(id)}`
      : `INSERT INTO base_value_testers (id, name, code_hash, created_at)
         VALUES (${sqlValue(id)}, ${sqlValue(trimmed)}, '${hash}', ${sqlValue(new Date().toISOString())})`,
  );
  const oldName = argValue("--claim");
  if (oldName) {
    // Tests sent since then carry an account or hash, so a copied name can't match.
    const claimed = query(
      `UPDATE base_value_tests SET tester_id = ${sqlValue(id)}
       WHERE contributor = ${sqlValue(oldName)} AND source = 'contributor'
         AND status = 'approved' AND tester_id IS NULL AND client_hash IS NULL
         AND discord_id IS NULL
       RETURNING id`,
    );
    console.log(`Linked ${claimed.length} earlier tests from ${oldName}.`);
  }
  console.log(`Tester code for ${trimmed} (shown once, send it privately):`);
  console.log(`  ${code}`);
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

function link() {
  const discordId = findAccount(process.argv[4] ?? "");
  const [tester] = query(
    `SELECT id, name FROM base_value_testers WHERE name = ${sqlValue(name.trim())}`,
  );
  if (!tester) fail(`No tester called ${name}.`);
  query(
    `UPDATE base_value_testers SET discord_id = ${sqlValue(discordId)} WHERE id = ${sqlValue(tester.id)}`,
  );
  query(
    `UPDATE base_value_tests SET tester_id = ${sqlValue(tester.id)} WHERE discord_id = ${sqlValue(discordId)}`,
  );
  console.log(`${tester.name} can now log in with Discord.`);
}

function reviewer() {
  const [tester] = query(
    `SELECT id, name, discord_id, revoked FROM base_value_testers WHERE name = ${sqlValue(name.trim())}`,
  );
  if (!tester) fail(`No tester called ${name}.`);
  const on = !hasFlag("--off");
  if (on && (tester.revoked || !tester.discord_id))
    fail(`${tester.name} must be trusted and linked to Discord first.`);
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
      `UPDATE base_value_tests SET hidden = 1
       WHERE tester_id = ${sqlValue(tester.id)} AND hidden = 0 RETURNING id`,
    );
    console.log(`Hid ${hidden.length} of their tests from the results.`);
  }
}

const named = name && !name.startsWith("--");
if (command === "list") list();
else if (command === "add" && named) add();
else if (command === "link" && named) link();
else if (command === "reviewer" && named) reviewer();
else if (command === "revoke" && named) revoke();
else
  fail(
    'Usage: testers.mjs list | add "Name" [--claim "Old name"] [--code "words-you-pick"] | link "Name" <Discord name or user ID> | reviewer "Name" [--off] | revoke "Name" [--hide-tests], with --local or --remote',
  );
