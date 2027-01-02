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

const URL = "https://api.cultistcircle.com/api/base-value-lab?view=mine";
const SITE = "https://cultistcircle.com";
const PEOPLE = {
  trusted: "100000000000000001",
  sender: "100000000000000002",
  other: "100000000000000003",
};
type Person = keyof typeof PEOPLE;
const token = (person: Person) => person.padEnd(43, "x");
const testId = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: Database;
let env: Env;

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
    if (name !== "trusted") continue;
    db.prepare(
      `INSERT INTO base_value_testers (id, name, discord_id, created_at)
       VALUES (?, ?, ?, '')`,
    ).run(name, name, id);
  }

  for (const id of ["gun", "other-gun"])
    db.prepare(
      `INSERT INTO base_value_subjects (id, mode, data_json, created_at)
       VALUES (?, 'pve', ?, '')`,
    ).run(id, JSON.stringify({ id, mode: "pve", name: id }));

  const prepare = (sql: string) => ({
    all: async () => ({ results: db.prepare(sql).all() }),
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
        all: async () => ({
          success: true,
          results: statement.all(...args),
        }),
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
      limit: vi.fn().mockResolvedValue({ success: true }),
    },
    AUTH_ORIGIN: "https://api.cultistcircle.com",
  } as unknown as Env;
});

async function call(
  person: Person | null,
  body?: object,
  origin: string | null = SITE,
  url = URL,
) {
  const response = await handleRequest(
    new Request(url, {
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
    data?: Record<string, unknown>[];
  };
  return { status: response.status, headers: response.headers, ...json };
}

function addTest(
  n: number,
  person: Person | null,
  status = "pending",
  extra: Record<string, unknown> = {},
) {
  const data = {
    id: testId(n),
    mode: "pve",
    createdAt: "2026-01-01T00:00:00Z",
    entries: [{ subjectId: "gun", qty: 1 }],
    fillers: [{ name: "Junk", baseValue: 100, qty: 1 }],
    timer: "8h",
    ...extra,
  };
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
const row = (n: number) =>
  db.prepare("SELECT * FROM base_value_tests WHERE id = ?").get(testId(n))!;
const savedTest = (n: number) => JSON.parse(String(row(n).data_json));
const publicIds = async () => {
  const { data } = (await call(
    null,
    undefined,
    SITE,
    URL.split("?")[0],
  )) as unknown as { data: { tests: { id: string }[] } };
  return data.tests.map((t) => t.id);
};
const edit = (n: number, over: object = {}) => ({
  id: testId(n),
  action: "edit",
  test: {
    entries: [{ subjectId: "gun", qty: 1 }],
    fillers: [],
    timer: "12h",
    notes: "",
    ...over,
  },
});

describe("My tests", () => {
  test("shows only your own tests, newest first, and no Discord IDs", async () => {
    addTest(1, "sender", "approved");
    addTest(2, "sender", "rejected");
    addTest(3, "other");
    addTest(4, null, "approved");
    const result = await call("sender");
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.data!.map((t) => [t.id, t.status])).toEqual([
      [testId(2), "rejected"],
      [testId(1), "approved"],
    ]);
    for (const id of Object.values(PEOPLE))
      expect(JSON.stringify(result.data)).not.toContain(id);
  });

  test("needs a login and our own site", async () => {
    addTest(1, "sender");
    const withdraw = { id: testId(1), action: "withdraw" };
    expect((await call(null)).status).toBe(401);
    expect((await call(null, withdraw)).status).toBe(401);
    for (const origin of ["https://evil.example", null])
      expect((await call("sender", withdraw, origin)).status).toBe(403);
    expect(row(1).hidden).toBe(0);
  });

  test("never lets someone change another person's test", async () => {
    addTest(1, "sender", "approved");
    const before = row(1);
    for (const body of [
      { id: testId(1), action: "withdraw" },
      { id: testId(1), action: "restore" },
      edit(1),
    ])
      for (const person of ["other", "trusted"] as const)
        expect((await call(person, body)).status).toBe(409);
    expect(row(1)).toEqual(before);
  });

  test("undoes a test and puts it back", async () => {
    addTest(1, "trusted", "approved");
    expect(await publicIds()).toEqual([testId(1)]);
    const undone = await call("trusted", {
      id: testId(1),
      action: "withdraw",
    });
    expect(undone.data).toMatchObject([{ id: testId(1), withdrawn: true }]);
    expect(await publicIds()).toEqual([]);
    // Nothing to edit until it is back.
    expect((await call("trusted", edit(1))).status).toBe(409);

    const back = await call("trusted", { id: testId(1), action: "restore" });
    expect(back.data).toMatchObject([
      { id: testId(1), withdrawn: false, status: "approved" },
    ]);
    expect(await publicIds()).toEqual([testId(1)]);
  });

  test("a test hidden by the owner stays hidden from its sender too", async () => {
    addTest(1, "sender", "approved");
    db.exec("UPDATE base_value_tests SET hidden = 1");
    const result = await call("sender", { id: testId(1), action: "restore" });
    expect(result.status).toBe(409);
    expect((await call("sender")).data).toEqual([]);
    expect(row(1).hidden).toBe(1);
  });

  test("a test that counted through trust waits once that is gone", async () => {
    addTest(1, "trusted", "approved");
    await call("trusted", { id: testId(1), action: "withdraw" });
    db.exec("UPDATE base_value_testers SET revoked = 1");
    await call("trusted", { id: testId(1), action: "restore" });
    expect(row(1).status).toBe("pending");
  });

  test("an edit can add an amulet and take it off again", async () => {
    addTest(1, "sender");
    await call("sender", edit(1, { amuletLevel: 16 }));
    expect(savedTest(1).amuletLevel).toBe(16);
    await call("sender", edit(1));
    expect(savedTest(1)).not.toHaveProperty("amuletLevel");
  });

  test("an edit sends a reviewed test back to review", async () => {
    addTest(1, "sender", "approved", { notes: "old", hideoutSkill: 12 });
    db.prepare(
      "UPDATE base_value_tests SET reviewed_by = ?, reviewed_at = 'x'",
    ).run(PEOPLE.trusted);
    const first = savedTest(1);
    expect((await call("sender", edit(1))).status).toBe(200);
    expect(row(1)).toMatchObject({
      status: "pending",
      reviewed_by: null,
      reviewed_at: null,
    });
    expect(savedTest(1)).toEqual({
      id: testId(1),
      mode: "pve",
      createdAt: first.createdAt,
      entries: [{ subjectId: "gun", qty: 1 }],
      fillers: [],
      timer: "12h",
      hideoutSkill: 12,
    });
    expect(await publicIds()).toEqual([]);
    // A second edit doesn't lose what was sent first.
    await call("sender", edit(1, { timer: "14h" }));
    expect(JSON.parse(String(row(1).original_json))).toEqual(first);
  });

  test("a trusted tester's counted test goes on counting, a rejected one doesn't", async () => {
    addTest(1, "trusted", "approved");
    addTest(2, "trusted", "rejected");
    await call("trusted", edit(1));
    await call("trusted", edit(2));
    expect(row(1).status).toBe("approved");
    expect(row(2).status).toBe("pending");
    expect(await publicIds()).toEqual([testId(1)]);
  });

  test("keeps the saved prediction only for the same gun", async () => {
    const prediction = { nested: 1, flat: 2, api: 3 };
    addTest(1, "sender", "pending", { prediction });
    await call("sender", edit(1));
    expect(savedTest(1).prediction).toEqual(prediction);
    await call(
      "sender",
      edit(1, { entries: [{ subjectId: "other-gun", qty: 1 }] }),
    );
    expect(savedTest(1).prediction).toBeUndefined();
  });

  test.each([
    { timer: "7h" },
    { entries: [] },
    { entries: [{ subjectId: "unknown", qty: 1 }] },
    { contributor: "someone else" },
  ])("refuses a bad edit %o", async (over) => {
    addTest(1, "sender");
    expect((await call("sender", edit(1, over))).status).toBe(400);
    expect(savedTest(1).timer).toBe("8h");
  });

  test("a reviewer can't approve what they haven't seen", async () => {
    addTest(1, "sender");
    db.exec("UPDATE base_value_testers SET can_review = 1");
    const url = URL.replace("mine", "review");
    await call("sender", edit(1));
    const approve = { id: testId(1), action: "approve" };
    const late = await call(
      "trusted",
      { ...approve, editedAt: null },
      SITE,
      url,
    );
    expect(late.status).toBe(409);
    const now = { ...approve, editedAt: row(1).edited_at };
    expect((await call("trusted", now, SITE, url)).status).toBe(200);
    expect(row(1).status).toBe("approved");
  });

  test("undoing tests doesn't get around the waiting limit", async () => {
    for (let n = 1; n <= 20; n++) {
      addTest(n, "sender");
      await call("sender", { id: testId(n), action: "withdraw" });
    }
    const send = {
      testId: testId(99),
      mode: "pve",
      entries: [{ subjectId: "gun", qty: 1 }],
      fillers: [],
      timer: "8h",
    };
    const lab = URL.split("?")[0];
    expect((await call("sender", send, SITE, lab)).status).toBe(503);
    db.exec("UPDATE base_value_tests SET withdrawn_at = '2026-01-01'");
    expect((await call("sender", send, SITE, lab)).status).toBeLessThan(300);
  });
});
