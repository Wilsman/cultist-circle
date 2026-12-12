import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { handleRequest } from "@/cloudflare/feedback/src/index";

// The rules live in SQL, so these run against a real database built from the
// migrations. Vite doesn't know node:sqlite, so it can't be imported.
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

const URL = "https://api.cultistcircle.com/api/base-value-lab?view=review";
const SITE = "https://cultistcircle.com";
const PEOPLE = {
  reviewer: "100000000000000001",
  second: "100000000000000002",
  trusted: "100000000000000003",
  sender: "100000000000000004",
};
type Person = keyof typeof PEOPLE;
const token = (person: Person) => person.padEnd(43, "x");
const testId = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: Database;
let env: Env;

function addTest(n: number, person: Person | null, status = "pending") {
  const data = { id: testId(n), mode: "pve", entries: [], fillers: [] };
  db.prepare(
    `INSERT INTO base_value_tests
       (id, mode, data_json, source, contributor, created_at, status, discord_id)
     VALUES (?, 'pve', ?, 'contributor', ?, ?, ?, ?)`,
  ).run(
    data.id,
    JSON.stringify(data),
    person,
    `2026-01-01T00:00:${String(n).padStart(2, "0")}Z`,
    status,
    person && PEOPLE[person],
  );
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort())
    db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  for (const [name, id] of Object.entries(PEOPLE)) {
    db.prepare(
      `INSERT INTO lab_users (discord_id, username, display_name, created_at, last_login_at)
       VALUES (?, ?, ?, '', '')`,
    ).run(id, name, `${name} shown`);
    db.prepare(
      `INSERT INTO lab_sessions (token_hash, discord_id, expires_at)
       VALUES (?, ?, '2999-01-01')`,
    ).run(
      createHash("sha256")
        .update(token(name as Person))
        .digest("hex"),
      id,
    );
    if (name === "sender") continue;
    db.prepare(
      `INSERT INTO base_value_testers (id, name, discord_id, created_at, can_review)
       VALUES (?, ?, ?, '', ?)`,
    ).run(name, name, id, name === "trusted" ? 0 : 1);
  }

  const prepare = (sql: string) => ({
    bind: (...values: string[]) => {
      const statement = db.prepare(sql);
      // D1 takes numbered values in order; node:sqlite wants them named.
      const args = sql.includes("?1")
        ? [Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v]))]
        : values;
      return {
        first: async () => statement.get(...args) ?? null,
        run: async () => ({
          success: true,
          meta: { changes: statement.run(...args).changes },
        }),
        all: async () => ({ results: statement.all(...args) }),
      };
    },
  });
  env = {
    DB: {
      prepare,
      batch: (list: { all: () => Promise<unknown> }[]) =>
        Promise.all(list.map((s) => s.all())),
    },
    FEEDBACK_RATE_LIMITER: {
      limit: vi.fn().mockResolvedValue({ success: false }),
    },
    AUTH_ORIGIN: "https://api.cultistcircle.com",
  } as unknown as Env;
});

async function call(
  person: Person | null,
  body?: object,
  origin: string | null = SITE,
) {
  const response = await handleRequest(
    new Request(URL, {
      method: body ? "POST" : "GET",
      headers: {
        ...(origin ? { Origin: origin } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(person ? { Cookie: `__Host-lab_session=${token(person)}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    env,
  );
  const json = (await response.json()) as {
    data?: Record<"waiting" | "decided", Record<string, unknown>[]>;
  };
  return { status: response.status, headers: response.headers, ...json };
}

const statusOf = (n: number) =>
  db.prepare("SELECT status FROM base_value_tests WHERE id = ?").get(testId(n))
    ?.status;

describe("Base Value Lab review", () => {
  test("is closed to everyone but reviewers, for reading and deciding", async () => {
    addTest(1, "sender");
    const approve = { id: testId(1), action: "approve" };
    for (const [person, status] of [
      [null, 401],
      ["sender", 403],
      // Trusted to send tests, not to review them.
      ["trusted", 403],
    ] as const) {
      for (const body of [undefined, approve]) {
        const result = await call(person, body);
        expect(result.status).toBe(status);
        expect(result.data).toBeUndefined();
      }
    }
    expect(statusOf(1)).toBe("pending");
  });

  test("stops working for a reviewer who is revoked", async () => {
    db.exec("UPDATE base_value_testers SET revoked = 1 WHERE id = 'reviewer'");
    expect((await call("reviewer")).status).toBe(403);
  });

  test("refuses other sites", async () => {
    addTest(1, "sender");
    const approve = { id: testId(1), action: "approve" };
    for (const origin of ["https://evil.example", null])
      expect((await call("reviewer", approve, origin)).status).toBe(403);
    const read = await call("reviewer", undefined, "https://evil.example");
    expect(read.status).toBe(403);
    expect(statusOf(1)).toBe("pending");
  });

  test("lists waiting tests with the sender's record, and no Discord IDs", async () => {
    addTest(1, "sender", "approved");
    addTest(2, "sender", "rejected");
    addTest(3, "sender");
    addTest(4, "reviewer");
    addTest(5, null);
    const result = await call("reviewer");
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.data!.waiting).toEqual([
      expect.objectContaining({
        id: testId(3),
        username: "sender",
        displayName: "sender shown",
        approvedBefore: 1,
        rejectedBefore: 1,
        own: false,
      }),
      expect.objectContaining({ id: testId(4), own: true }),
      expect.objectContaining({ id: testId(5), username: null, own: false }),
    ]);
    // Nobody reviewed the first two, so there is nothing to undo.
    expect(result.data!.decided).toEqual([]);
    for (const id of Object.values(PEOPLE))
      expect(JSON.stringify(result.data)).not.toContain(id);
  });

  test.each([
    ["approve", "approved"],
    ["reject", "rejected"],
  ])(
    "can %s a test, shows who did, and can undo it",
    async (action, status) => {
      addTest(1, "sender");
      const decided = await call("reviewer", { id: testId(1), action });
      expect(decided.status).toBe(200);
      expect(statusOf(1)).toBe(status);
      expect(decided.data).toMatchObject({
        waiting: [],
        decided: [{ id: testId(1), status, reviewer: "reviewer shown" }],
      });
      // Someone else got there first.
      const late = await call("second", { id: testId(1), action });
      expect(late.status).toBe(409);

      const undone = await call("second", { id: testId(1), action: "undo" });
      expect(undone.status).toBe(200);
      expect(statusOf(1)).toBe("pending");
      expect(undone.data).toMatchObject({ decided: [] });
    },
  );

  test("never lets a reviewer decide or undo their own test", async () => {
    addTest(1, "reviewer");
    for (const action of ["approve", "reject"])
      expect((await call("reviewer", { id: testId(1), action })).status).toBe(
        409,
      );
    await call("second", { id: testId(1), action: "reject" });
    expect(
      (await call("reviewer", { id: testId(1), action: "undo" })).status,
    ).toBe(409);
    expect(statusOf(1)).toBe("rejected");
  });

  test("leaves tests that never needed a review alone", async () => {
    addTest(1, "trusted", "approved");
    const result = await call("reviewer", { id: testId(1), action: "undo" });
    expect(result.status).toBe(409);
    expect(statusOf(1)).toBe("approved");
  });

  test.each([
    { action: "approve" },
    { id: "1", action: "approve" },
    { id: testId(1), action: "trust" },
  ])("refuses a bad request %o", async (body) => {
    expect((await call("reviewer", body)).status).toBe(400);
  });
});
