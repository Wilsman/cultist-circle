#!/usr/bin/env bun
/**
 * Review page for Base Value Lab tests sent by the public (local only). The
 * site's /base-value-lab/review does the same for chosen testers. Only this one
 * can also trust someone, or reject everything they sent.
 *
 * Reads the waiting tests through YOUR wrangler login, works out what each
 * one would change and serves a page on 127.0.0.1 with Approve and Reject.
 * Those buttons write to the database you opened, so use --local to try it.
 *
 * Usage:
 *   bun run lab:review                  # the live queue
 *   bun run lab:review -- --local       # local D1 (bun run dev)
 *   bun run lab:review -- --port 3220
 */

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseState } from "../../lib/base-value-lab";
import { setupKey, testImpact } from "../../lib/base-value-review";
import { gunVersion } from "../../lib/base-value-site";
import { testReference } from "../../lib/base-value-submission";
import { hasFlag, runD1, serveLocal, sqlValue } from "../lib/local-d1.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
const useLocal = hasFlag("--local");
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DISCORD_ID = /^[0-9]{15,22}$/;
/** Approved tests before someone is worth trusting. */
const READY_TO_TRUST = 5;

const query = (text) => runD1(text, { useLocal });

// Item values the sender's browser reported are checked against the local
// lab's cache, so an edited value can't slip through.
const knownValues = {};
for (const mode of ["pvp", "pve"]) {
  const file = join(DIR, `items-${mode}.json`);
  if (!existsSync(file)) continue;
  const raw = JSON.parse(readFileSync(file, "utf8"));
  knownValues[mode] = new Map(
    (raw.items ?? raw).map((it) => [it.id, Math.round(it.basePrice)]),
  );
}

function fillerProblem(mode, filler) {
  const known = knownValues[mode];
  if (!known) return "value not checked";
  if (!filler.itemId || !known.has(filler.itemId)) return "unknown item";
  const value = known.get(filler.itemId);
  return value === filler.baseValue
    ? null
    : `item data says ${value.toLocaleString("en-US")}`;
}

let rows = { subjects: [], tests: [] };
function refresh() {
  rows = {
    subjects: query(
      "SELECT data_json FROM base_value_subjects WHERE hidden = 0",
    ).map((r) => JSON.parse(r.data_json)),
    tests: query(
      `SELECT t.id, t.data_json, t.contributor, t.created_at, t.status, t.edited_at,
              t.discord_id, u.username, u.display_name
       FROM base_value_tests t
       LEFT JOIN lab_users u ON u.discord_id = t.discord_id
       WHERE t.hidden = 0 ORDER BY t.created_at`,
    ),
  };
}

const RANK = { conflict: 0, settles: 0, unknown: 1, narrows: 2, agrees: 3, amulet: 4 };

function queue() {
  const subjects = parseState({
    version: 1,
    subjects: rows.subjects,
    tests: [],
  }).subjects;
  const label = (id) => {
    const subject = subjects.find((s) => s.id === id);
    if (!subject) return "Unknown item";
    const version = gunVersion(subject);
    return version ? `${version.name} (${version.tag})` : subject.name;
  };
  const parse = (row) => JSON.parse(row.data_json);
  const approved = rows.tests.filter((r) => r.status === "approved").map(parse);
  const waiting = rows.tests.filter((r) => r.status === "pending");
  const by = (discordId, status) =>
    discordId
      ? rows.tests.filter(
          (r) => r.discord_id === discordId && r.status === status,
        ).length
      : 0;

  const pending = waiting.map((row) => {
    const test = parse(row);
    const impact = testImpact(subjects, approved, test);
    const same = (other) => {
      const t = other === row ? null : parse(other);
      return (
        t &&
        t.timer === test.timer &&
        setupKey(t) === setupKey(test) &&
        other.discord_id !== row.discord_id
      );
    };
    return {
      id: row.id,
      reference: testReference(row.id),
      sentAt: row.created_at,
      editedAt: row.edited_at,
      name: row.username ?? row.contributor,
      displayName: row.display_name,
      discordId: row.discord_id,
      approvedBefore: by(row.discord_id, "approved"),
      rejectedBefore: by(row.discord_id, "rejected"),
      readyToTrust: by(row.discord_id, "approved") >= READY_TO_TRUST,
      timer: test.timer,
      playedMode: test.playedMode,
      skill: test.hideoutSkill,
      amuletLevel: test.amuletLevel,
      gameVersion: test.gameVersion,
      notes: test.notes,
      items: [
        ...test.entries.map((e) => ({
          qty: e.qty,
          name: label(e.subjectId),
          tested: true,
        })),
        ...test.fillers.map((f) => ({
          qty: f.qty,
          name: f.name,
          value: f.baseValue,
          problem: fillerProblem(test.mode, f),
        })),
      ],
      verdict: impact.verdict,
      changes: impact.changes.map((c) => ({
        ...c,
        name: label(c.subjectId),
        // Infinity has no JSON form.
        before: { lo: c.before.lo, hi: finite(c.before.hi) },
        after: { lo: c.after.lo, hi: finite(c.after.hi) },
      })),
      // Matching reports move a test up the list. They never approve it:
      // one person can send the same test twice.
      matches: rows.tests.filter((r) => r.status !== "rejected" && same(r))
        .length,
    };
  });
  pending.sort(
    (a, b) =>
      b.matches - a.matches ||
      RANK[a.verdict] - RANK[b.verdict] ||
      a.sentAt.localeCompare(b.sentAt),
  );
  return { source: useLocal ? "local" : "live", pending };
}

const finite = (n) => (Number.isFinite(n) ? n : null);

/** Makes a Discord account a trusted tester. */
function trust(discordId) {
  const id = sqlValue(discordId);
  const [user] = query(
    `SELECT username FROM lab_users WHERE discord_id = ${id}`,
  );
  if (!user) throw new Error("That account has not logged in.");
  const name = sqlValue(user.username);
  const [taken] = query(
    `SELECT name FROM base_value_testers
     WHERE name = ${name} AND discord_id IS NOT ${id}`,
  );
  // Discord names aren't proof of who someone was before login existed.
  if (taken)
    throw new Error(
      `There is already a tester called ${taken.name}. If this is the same person, run: bun run lab:testers -- add "${taken.name}" ${discordId} ${useLocal ? "--local" : "--remote"}`,
    );
  query(
    `INSERT INTO base_value_testers (id, name, discord_id, created_at)
     VALUES (${sqlValue(randomUUID())}, ${name}, ${id}, ${sqlValue(new Date().toISOString())})
     ON CONFLICT(discord_id) DO UPDATE SET revoked = 0`,
  );
  query(
    `UPDATE base_value_tests SET tester_id =
       (SELECT id FROM base_value_testers WHERE discord_id = ${id})
     WHERE discord_id = ${id}`,
  );
}

/** Returns how many tests changed, or null for a bad request. */
function decide({ action, id, discordId, editedAt }) {
  const now = sqlValue(new Date().toISOString());
  if ((action === "approve" || action === "reject") && UUID.test(id ?? "")) {
    return query(
      `UPDATE base_value_tests SET status = '${action === "approve" ? "approved" : "rejected"}',
         reviewed_by = NULL, reviewed_at = ${now}
       WHERE id = ${sqlValue(id)} AND status = 'pending'
         AND hidden = 0
         AND edited_at IS ${editedAt ? sqlValue(editedAt) : "NULL"} RETURNING id`,
    ).length;
  }
  if (!DISCORD_ID.test(discordId ?? "")) return null;
  if (action === "trust") {
    trust(discordId);
    return 0;
  }
  if (action === "reject-person") {
    return query(
      `UPDATE base_value_tests SET status = 'rejected',
         reviewed_by = NULL, reviewed_at = ${now}
       WHERE discord_id = ${sqlValue(discordId)} AND status != 'rejected' RETURNING id`,
    ).length;
  }
  return null;
}

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(request) {
  const url = new URL(request.url);
  // This server can change the live results, so refuse requests that reach it
  // through another site: a foreign page's Origin or a rebound host name.
  if (url.hostname !== "127.0.0.1") return json({ error: "Forbidden" }, 403);
  if (url.pathname === "/" && request.method === "GET")
    return new Response(Bun.file(join(DIR, "review.html")), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
      },
    });
  try {
    if (url.pathname === "/queue" && request.method === "GET") {
      refresh();
      return json(queue());
    }
    if (url.pathname === "/decide" && request.method === "POST") {
      if (request.headers.get("origin") !== url.origin)
        return json({ error: "Forbidden" }, 403);
      const changed = decide(await request.json());
      if (changed === null) return json({ error: "Invalid request" }, 400);
      refresh();
      return json({ changed, ...queue() });
    }
  } catch (error) {
    console.error(error);
    return json({ error: error.message }, 500);
  }
  return json({ error: "Not found" }, 404);
}

if (!Object.keys(knownValues).length)
  console.warn(
    "No item cache, so item values can't be checked. Run `bun run lab` once to make it.",
  );
console.log(
  useLocal
    ? "Reviewing the LOCAL database."
    : "Reviewing the LIVE database. Approve and Reject change the public results.",
);
await serveLocal(handle, { label: "Lab review" });
