#!/usr/bin/env bun
/**
 * Review page for Base Value Lab tests sent by the public (local only).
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
const HASH = /^[0-9a-f]{64}$/;
/** Approved tests before someone is worth giving a code. */
const READY_FOR_CODE = 5;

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

let rows = { subjects: [], tests: [], testers: [] };
function refresh() {
  rows = {
    subjects: query(
      "SELECT data_json FROM base_value_subjects WHERE hidden = 0",
    ).map((r) => JSON.parse(r.data_json)),
    tests: query(
      `SELECT id, data_json, contributor, created_at, status, tester_id, client_hash
       FROM base_value_tests WHERE hidden = 0 ORDER BY created_at`,
    ),
    testers: query("SELECT id, name, revoked FROM base_value_testers"),
  };
}

const RANK = { conflict: 0, settles: 0, unknown: 1, narrows: 2, agrees: 3 };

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
  const by = (hash, status) =>
    hash
      ? rows.tests.filter((r) => r.client_hash === hash && r.status === status)
          .length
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
        other.client_hash !== row.client_hash
      );
    };
    const name = row.contributor?.trim().toLowerCase();
    return {
      id: row.id,
      reference: testReference(row.id),
      sentAt: row.created_at,
      name: row.contributor,
      clientHash: row.client_hash,
      approvedBefore: by(row.client_hash, "approved"),
      rejectedBefore: by(row.client_hash, "rejected"),
      readyForCode: by(row.client_hash, "approved") >= READY_FOR_CODE,
      usesTesterName: rows.testers.some((t) => t.name.toLowerCase() === name),
      timer: test.timer,
      playedMode: test.playedMode,
      skill: test.hideoutSkill,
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

/** Returns how many tests changed. */
function decide({ action, id, clientHash }) {
  if ((action === "approve" || action === "reject") && UUID.test(id ?? "")) {
    return query(
      `UPDATE base_value_tests SET status = '${action === "approve" ? "approved" : "rejected"}'
       WHERE id = ${sqlValue(id)} AND status = 'pending' RETURNING id`,
    ).length;
  }
  if (action === "reject-person" && HASH.test(clientHash ?? "")) {
    return query(
      `UPDATE base_value_tests SET status = 'rejected'
       WHERE client_hash = ${sqlValue(clientHash)} AND status != 'rejected' RETURNING id`,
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
