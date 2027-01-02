import { describe, expect, test, vi } from "vitest";
import { handleRequest } from "@/cloudflare/feedback/src/index";

const URL = "https://cultist-circle-feedback.example/api/base-value-lab";
const valid = {
  testId: "6f1c6d2e-6c0b-4d4e-9a49-0b8c2a7e5d11",
  mode: "pve",
  entries: [{ subjectId: "mp5-default", qty: 5 }],
  fillers: [
    {
      itemId: "590a3d9c86f774385926e510",
      name: "Ultraviolet lamp",
      baseValue: 15554,
      qty: 1,
    },
  ],
  timer: "6h",
  hideoutSkill: 12,
  amuletLevel: 12,
  contributor: "Tester",
};

const SENDER = {
  discord_id: "100000000000000001",
  username: "sender",
  display_name: "Sender",
  tester_id: null as string | null,
  tester_name: null as string | null,
};
const TRUSTED = { ...SENDER, tester_id: "tester-1", tester_name: "Trusted" };
const COOKIE = `__Host-lab_session=${"a".repeat(43)}`;

function createEnv({
  known = 1,
  limited = false,
  pending = 0,
  mine = 0,
  // Who the login cookie belongs to, and whether that account is trusted.
  user = SENDER as typeof SENDER | null,
} = {}) {
  const run = vi.fn().mockResolvedValue({ success: true, meta: {} });
  // The values bound to the INSERT, or undefined when nothing was saved.
  const saved = vi.fn();
  const lookups = vi.fn();
  const prepare = vi.fn((sql: string) => ({
    bind: (...values: unknown[]) => {
      if (sql.includes("INSERT")) saved(sql, values);
      else lookups(sql, values);
      return {
        run,
        first: vi
          .fn()
          .mockResolvedValue(
            sql.includes("lab_sessions")
              ? user
              : sql.includes("status = 'pending'")
                ? { n: pending, mine }
                : { n: known },
          ),
      };
    },
  }));
  const rows = [
    {
      results: [
        {
          data_json: JSON.stringify({
            id: "mp5-default",
            mode: "pve",
            name: "MP5",
            kind: "weapon",
          }),
        },
      ],
    },
    {
      results: [
        {
          data_json: JSON.stringify({
            id: "t1",
            mode: "pve",
            entries: [],
            fillers: [],
            timer: "6h",
          }),
          source: "contributor",
          contributor: "Tester",
        },
        { data_json: "not json", source: "owner", contributor: null },
      ],
    },
  ];
  // Saving a test runs its inserts in one batch; reading the lab is the other.
  const batch = vi.fn((statements: { run?: typeof run }[]) =>
    statements[0]?.run
      ? Promise.all(statements.map((statement) => statement.run!()))
      : Promise.resolve(rows),
  );
  const limit = vi.fn().mockResolvedValue({ success: !limited });
  const env = {
    DB: { prepare, batch },
    FEEDBACK_RATE_LIMITER: { limit },
    AUTH_ORIGIN: "https://api.cultistcircle.com",
  } as unknown as Env;
  return { env, prepare, saved, lookups, run, limit };
}

function post(
  body: unknown,
  { origin = "https://cultistcircle.com", cookie = COOKIE } = {},
) {
  return new Request(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "CF-Connecting-IP": "203.0.113.7",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("Base Value Lab API", () => {
  test("returns shared subjects and tests, skipping unreadable rows", async () => {
    const { env, prepare } = createEnv();
    const response = await handleRequest(
      new Request(URL, { headers: { Origin: "https://cultistcircle.com" } }),
      env,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { subjects: unknown[]; tests: unknown[] };
    };
    expect(body.data.subjects).toHaveLength(1);
    expect(body.data.tests).toEqual([
      expect.objectContaining({
        id: "t1",
        source: "contributor",
        contributor: "Tester",
      }),
    ]);
    // Pending and rejected tests must never reach the page.
    expect(prepare.mock.calls[1][0]).toContain("status = 'approved'");
  });

  test("keeps a public test out of the results until it is reviewed", async () => {
    const { env, saved, limit } = createEnv();
    const response = await handleRequest(post(valid), env);
    expect(response.status).toBe(201);
    expect(limit).toHaveBeenCalledWith({ key: "bvl:203.0.113.7" });
    expect(await response.json()).toMatchObject({
      data: { status: "pending" },
    });
    const [sql, values] = saved.mock.calls[0];
    expect(sql).toContain("ON CONFLICT(id) DO NOTHING");
    const [id, mode, json, contributor, , status, testerId, discordId] = values;
    // The name comes from the login, not from the one the sender typed.
    expect([id, mode, contributor, status, testerId, discordId]).toEqual([
      valid.testId,
      "pve",
      "sender",
      "pending",
      null,
      SENDER.discord_id,
    ]);
    expect(JSON.parse(json)).toMatchObject({
      id: valid.testId,
      entries: valid.entries,
      fillers: valid.fillers,
      timer: "6h",
      hideoutSkill: 12,
      amuletLevel: 12,
    });
  });

  test("asks for a Discord login before saving a test", async () => {
    for (const { env, request, run } of [
      { ...createEnv(), request: post(valid, { cookie: "" }) },
      { ...createEnv({ user: null }), request: post(valid) },
    ]) {
      const response = await handleRequest(request, env);
      expect(response.status).toBe(401);
      expect(run).not.toHaveBeenCalled();
    }
  });

  test("looks the login cookie up by its hash only", async () => {
    const { env, lookups } = createEnv();
    await handleRequest(post(valid), env);
    const [sql, values] = lookups.mock.calls.find(([text]) =>
      text.includes("lab_sessions"),
    )!;
    expect(sql).toContain("s.expires_at > ?");
    expect(sql).toContain("t.revoked = 0");
    expect(values[0]).toMatch(/^[0-9a-f]{64}$/);
  });

  test("approves a trusted account's test at once, even with a full queue", async () => {
    const { env, saved } = createEnv({ user: TRUSTED, pending: 1000 });
    const response = await handleRequest(post(valid), env);
    expect(response.status).toBe(201);
    const values = saved.mock.calls[0][1];
    expect([values[3], values[5], values[6], values[7]]).toEqual([
      "Trusted",
      "approved",
      "tester-1",
      SENDER.discord_id,
    ]);
  });

  test("ignores a tester code from before Discord login", async () => {
    const body = { ...valid, testerCode: "EXAMPLE-CODE-0000" };
    const loggedOut = createEnv({ user: null });
    const refused = await handleRequest(
      post(body, { cookie: "" }),
      loggedOut.env,
    );
    expect(refused.status).toBe(401);
    expect(loggedOut.run).not.toHaveBeenCalled();

    const { env, saved } = createEnv();
    expect((await handleRequest(post(body), env)).status).toBe(201);
    expect(saved.mock.calls[0][1][5]).toBe("pending");
    expect(JSON.stringify(saved.mock.calls)).not.toContain(body.testerCode);
  });

  test.each([{ pending: 1000 }, { pending: 20, mine: 20 }])(
    "stops taking public tests at the limit %o",
    async (queue) => {
      const { env, run } = createEnv(queue);
      expect((await handleRequest(post(valid), env)).status).toBe(503);
      expect(run).not.toHaveBeenCalled();
    },
  );

  test("keeps the prediction and patch with the report, not as measured values", async () => {
    const { env, saved } = createEnv();
    const prediction = { api: 100, nested: 150, flat: 151.75 };
    const body = { ...valid, prediction, gameVersion: "1.0.1" };
    expect((await handleRequest(post(body), env)).status).toBe(201);
    expect(JSON.parse(saved.mock.calls[0][1][2])).toMatchObject({
      prediction,
      gameVersion: body.gameVersion,
      timer: valid.timer,
    });
    const invalid = { ...body, prediction: { ...prediction, flat: -1 } };
    expect((await handleRequest(post(invalid), env)).status).toBe(400);
  });

  test("saves the game mode a contributor plays, when given", async () => {
    const { env, saved } = createEnv();
    await handleRequest(post({ ...valid, playedMode: "season" }), env);
    expect(JSON.parse(saved.mock.calls[0][1][2])).toMatchObject({
      playedMode: "season",
    });
    const plain = createEnv();
    await handleRequest(post(valid), plain.env);
    expect(JSON.parse(plain.saved.mock.calls[0][1][2])).not.toHaveProperty(
      "playedMode",
    );
  });

  test("rejects a test for an item that isn't being tested", async () => {
    const { env, run } = createEnv({ known: 0 });
    const response = await handleRequest(post(valid), env);
    expect(response.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  describe("a gun the lab doesn't have", () => {
    const gun = {
      id: "0d9a8c1e-3f57-4a63-8a55-2f4c1f0b7e21",
      mode: "pve",
      itemId: "707265736574000000000072",
      name: "ADAR 2-15 5.56x45 carbine PK-06",
      kind: "weapon",
      durability: 100,
      owned: 1,
      apiBaseValue: 136195,
      frameValue: 6300,
      parts: [{ name: "PK-06 sight", count: 1 }],
    };
    const body = {
      ...valid,
      entries: [{ subjectId: gun.id, qty: 1 }],
      fillers: [],
      newSubjects: [gun],
    };

    test("is saved with a trusted tester's test", async () => {
      const { env, saved } = createEnv({ user: TRUSTED, known: 0 });
      expect((await handleRequest(post(body), env)).status).toBe(201);
      const valuesFor = (table: string) =>
        saved.mock.calls.find(([sql]) => sql.includes(`INTO ${table}`))![1];
      const subject = valuesFor("base_value_subjects");
      expect(subject.slice(0, 2)).toEqual([gun.id, "pve"]);
      expect(JSON.parse(subject[2])).toEqual(gun);
      expect(JSON.parse(valuesFor("base_value_tests")[2])).not.toHaveProperty(
        "newSubjects",
      );
    });

    test("is refused from anyone else", async () => {
      const { env, run } = createEnv();
      expect((await handleRequest(post(body), env)).status).toBe(403);
      expect(run).not.toHaveBeenCalled();
    });

    test.each([
      { entries: valid.entries },
      { newSubjects: [gun, gun] },
      { newSubjects: [{ ...gun, mode: "pvp" }] },
      { newSubjects: [{ ...gun, hidden: 1 }] },
    ])("is refused when it doesn't belong to the test %o", async (change) => {
      const { env, run } = createEnv({ user: TRUSTED });
      const response = await handleRequest(post({ ...body, ...change }), env);
      expect(response.status).toBe(400);
      expect(run).not.toHaveBeenCalled();
    });
  });

  test.each([
    { timer: "7h" },
    { mode: "season" },
    { entries: [] },
    { entries: [{ subjectId: "bad id!", qty: 1 }] },
    {
      entries: [
        { subjectId: "a", qty: 1 },
        { subjectId: "a", qty: 2 },
      ],
    },
    { hideoutSkill: 52 },
    { amuletLevel: 0 },
    { playedMode: "arena" },
    { fillers: [{ name: "x", baseValue: -1, qty: 1 }] },
    { extra: true },
  ])("rejects an invalid test %o", async (change) => {
    const { env, run } = createEnv();
    const response = await handleRequest(post({ ...valid, ...change }), env);
    expect(response.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  test("blocks other sites and rate-limited clients", async () => {
    const blocked = createEnv();
    expect(
      (
        await handleRequest(
          post(valid, { origin: "https://evil.example" }),
          blocked.env,
        )
      ).status,
    ).toBe(403);
    const limited = createEnv({ limited: true });
    expect((await handleRequest(post(valid), limited.env)).status).toBe(429);
    expect(limited.run).not.toHaveBeenCalled();
  });
});
