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
    run(...values: unknown[]): { changes: number };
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
          run: async () => ({
            meta: { changes: db.prepare(sql).run(...values).changes },
          }),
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
  {
    path = "/auth/feedback",
    origin = SITE,
    method = "GET",
    body,
  }: { path?: string; origin?: string; method?: string; body?: object } = {},
) {
  const response = await handleRequest(
    new Request(`https://api.cultistcircle.com${path}`, {
      method,
      headers: {
        Origin: origin,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(id ? { Cookie: `__Host-lab_session=${id.padEnd(43, "x")}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    env,
  );
  return {
    status: response.status,
    cache: response.headers.get("cache-control"),
    headers: response.headers,
    body: JSON.parse((await response.text()) || "{}") as {
      data?: Record<string, unknown>;
    },
  };
}

const decide = (id: string | null, action: string, origin = SITE) =>
  call(id, { method: "POST", origin, body: { id: "one", action } });
const statusOf = (id: string) =>
  db.prepare("SELECT status FROM recipe_submissions WHERE id = ?").get(id)
    ?.status;

describe("owner's feedback", () => {
  test("gives the owner the messages and sent recipes, newest first", async () => {
    const { status, cache, body } = await call(OWNER);
    expect(status).toBe(200);
    expect(cache).toBe("no-store");
    expect(body.data).toMatchObject({
      feedback: [
        { type: "Feature", description: "Newer message", version: null },
        { type: "Issue", description: "Older message", version: "1.0.0" },
      ],
      submissions: [
        {
          id: "one",
          status: "pending",
          gameMode: "pve",
          sacrifices: [{ name: "A" }],
        },
        { id: "two", status: "rejected" },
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

  test.each([
    ["approve", "approved"],
    ["reject", "rejected"],
  ])("lets the owner %s a recipe once, and undo it", async (action, status) => {
    const saved = await decide(OWNER, action);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toEqual({ id: "one", status });
    expect(statusOf("one")).toBe(status);
    // Another tab that still shows it as waiting.
    expect((await decide(OWNER, "approve")).status).toBe(409);
    expect((await decide(OWNER, "reject")).status).toBe(409);
    expect(statusOf("one")).toBe(status);

    expect((await decide(OWNER, "undo")).status).toBe(200);
    expect(statusOf("one")).toBe("pending");
    expect((await decide(OWNER, "undo")).status).toBe(409);
    expect(statusOf("two")).toBe("rejected");
  });

  test("lets nobody else decide", async () => {
    expect((await decide(null, "approve")).status).toBe(401);
    expect((await decide(REVIEWER, "approve")).status).toBe(403);
    const evil = await decide(OWNER, "approve", "https://evil.example");
    expect(evil.status).toBe(403);
    expect(statusOf("one")).toBe("pending");
  });

  test("refuses a decision it doesn't know", async () => {
    for (const action of ["delete", "toString"])
      expect((await decide(OWNER, action)).status).toBe(400);
    expect((await call(OWNER, { method: "POST" })).status).toBe(400);
  });

  test("answers the check browsers make before sending a decision", async () => {
    const check = await call(null, { method: "OPTIONS" });
    expect(check.status).toBe(204);
    expect(check.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(check.headers.get("access-control-allow-credentials")).toBe("true");
    expect(check.headers.get("access-control-allow-methods")).toContain("POST");
    const evil = { method: "OPTIONS", origin: "https://evil.example" };
    expect((await call(null, evil)).status).toBe(403);
  });

  test("refuses other sites and other methods", async () => {
    const evil = await call(OWNER, { origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    expect(evil.body.data).toBeUndefined();
    expect((await call(OWNER, { method: "DELETE" })).status).toBe(405);
  });

  test("tells the site who the owner is", async () => {
    const me = { path: "/auth/me" };
    expect((await call(OWNER, me)).body.data?.isOwner).toBe(true);
    expect((await call(REVIEWER, me)).body.data?.isOwner).toBe(false);
  });
});
