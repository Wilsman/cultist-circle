import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { handleRequest } from "@/cloudflare/feedback/src/index";

// A real database built from the migrations, as in lab-review.test.ts.
interface Database {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...values: unknown[]): Record<string, unknown> | undefined;
    all(...values: unknown[]): Record<string, unknown>[];
    run(...values: unknown[]): unknown;
  };
}
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as unknown as {
  DatabaseSync: new (path: string) => Database;
};
const MIGRATIONS = join(process.cwd(), "cloudflare/feedback/migrations");
const SITE = "https://cultistcircle.com";
const OWNER = "100000000000000001";
const REVIEWER = "100000000000000002";

let db: Database;
let env: Env & { OWNER_DISCORD_ID?: string };

function addUser(id: string, username: string) {
  db.prepare(
    `INSERT INTO lab_users (discord_id, username, created_at, last_login_at)
     VALUES (?, ?, '', '')`,
  ).run(id, username);
  db.prepare(
    `INSERT INTO lab_sessions (token_hash, discord_id, expires_at)
     VALUES (?, ?, '2999-01-01')`,
  ).run(createHash("sha256").update(id.padEnd(43, "x")).digest("hex"), id);
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort())
    db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  addUser(OWNER, "old.name");
  addUser(REVIEWER, "reviewer");
  db.prepare(
    `INSERT INTO base_value_testers (id, name, discord_id, created_at, can_review)
     VALUES ('t', 'Reviewer', ?, '', 1)`,
  ).run(REVIEWER);
  db.exec(`
    INSERT INTO feedback (feedback_type, description, app_version, created_at)
    VALUES ('Issue', 'Older message', '1.0.0', '2026-01-01T00:00:00Z'),
           ('Feature', 'Newer message', NULL, '2026-01-02T00:00:00Z');
    INSERT INTO recipe_submissions
      (id, game_mode, timer_seconds, sacrifices_json, rewards_json, status, created_at)
    VALUES ('one', 'pve', 360, '[{"id":"a","name":"A","quantity":1}]', '[]', 'pending', '2026-01-01'),
           ('two', 'pvp', 360, '[]', '[]', 'rejected', '2026-01-01');
    INSERT INTO recipe_feedback (recipe_id, client_hash, vote, updated_at)
    VALUES ('r', 'private-hash', 'worked', '2026-01-01');
  `);
  env = {
    DB: {
      prepare: (sql: string) => ({
        bind: (...values: unknown[]) => ({
          first: async () => db.prepare(sql).get(...values) ?? null,
          all: async () => ({ results: db.prepare(sql).all(...values) }),
        }),
      }),
      batch: (list: { all: () => Promise<unknown> }[]) =>
        Promise.all(list.map((s) => s.all())),
    },
    AUTH_ORIGIN: "https://api.cultistcircle.com",
    OWNER_DISCORD_ID: OWNER,
  } as unknown as typeof env;
});

async function call(
  id: string | null,
  { path = "/auth/feedback", origin = SITE, method = "GET" } = {},
) {
  const response = await handleRequest(
    new Request(`https://api.cultistcircle.com${path}`, {
      method,
      headers: {
        Origin: origin,
        ...(id ? { Cookie: `__Host-lab_session=${id.padEnd(43, "x")}` } : {}),
      },
    }),
    env,
  );
  return {
    status: response.status,
    cache: response.headers.get("cache-control"),
    body: (await response.json()) as { data?: Record<string, unknown> },
  };
}

describe("owner's feedback", () => {
  test("gives the owner the messages and waiting recipes, newest first", async () => {
    const { status, cache, body } = await call(OWNER);
    expect(status).toBe(200);
    expect(cache).toBe("no-store");
    expect(body.data).toMatchObject({
      feedback: [
        { type: "Feature", description: "Newer message", version: null },
        { type: "Issue", description: "Older message", version: "1.0.0" },
      ],
      submissions: [
        { id: "one", gameMode: "pve", sacrifices: [{ name: "A" }] },
      ],
      totals: { feedback: 2, submissions: 1 },
    });
    expect(JSON.stringify(body)).not.toContain("private-hash");
    expect(JSON.stringify(body)).not.toContain(OWNER);
  });

  test("gives nobody else anything, reviewers included", async () => {
    for (const [id, status] of [
      [null, 401],
      [REVIEWER, 403],
    ] as const) {
      const result = await call(id);
      expect(result.status).toBe(status);
      expect(result.body.data).toBeUndefined();
    }
  });

  test("goes by the account, not its username", async () => {
    db.exec(
      "UPDATE lab_users SET username = 'renamed' WHERE username = 'old.name'",
    );
    db.exec(
      "UPDATE lab_users SET username = 'old.name' WHERE username = 'reviewer'",
    );
    expect((await call(OWNER)).status).toBe(200);
    expect((await call(REVIEWER)).status).toBe(403);
  });

  test.each([undefined, ""])(
    "is closed when the owner is %o",
    async (owner) => {
      env.OWNER_DISCORD_ID = owner;
      expect((await call(OWNER)).status).toBe(403);
    },
  );

  test("refuses other sites and anything but reading", async () => {
    const evil = await call(OWNER, { origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    expect(evil.body.data).toBeUndefined();
    expect((await call(OWNER, { method: "POST" })).status).toBe(405);
  });

  test("tells the site who the owner is", async () => {
    const me = { path: "/auth/me" };
    expect((await call(OWNER, me)).body.data?.isOwner).toBe(true);
    expect((await call(REVIEWER, me)).body.data?.isOwner).toBe(false);
  });
});
