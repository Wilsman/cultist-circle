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
  contributor: "Tester",
};

function createEnv({
  known = 1,
  limited = false,
  pending = 0,
  tester = null as { id: string; name: string } | null,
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
            sql.includes("base_value_testers")
              ? tester
              : { n: sql.includes("status = ?") ? pending : known },
          ),
      };
    },
  }));
  const batch = vi.fn().mockResolvedValue([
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
  ]);
  const limit = vi.fn().mockResolvedValue({ success: !limited });
  const env = {
    DB: { prepare, batch },
    FEEDBACK_RATE_LIMITER: { limit },
  } as unknown as Env;
  return { env, prepare, saved, lookups, run, limit };
}

function post(body: unknown, origin = "https://cultistcircle.com") {
  return new Request(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "CF-Connecting-IP": "203.0.113.7",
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
    const [id, mode, json, contributor, , status, testerId] = values;
    expect([id, mode, contributor, status, testerId]).toEqual([
      valid.testId,
      "pve",
      "Tester",
      "pending",
      null,
    ]);
    expect(JSON.parse(json)).toMatchObject({
      id: valid.testId,
      entries: valid.entries,
      fillers: valid.fillers,
      timer: "6h",
      hideoutSkill: 12,
    });
  });

  test("approves a trusted tester's test under the name on their code", async () => {
    const { env, saved, lookups } = createEnv({
      tester: { id: "tester-1", name: "Trusted" },
    });
    const testerCode = "EXAMPLE-CODE-0000";
    const response = await handleRequest(
      post({ ...valid, contributor: "Someone else", testerCode }),
      env,
    );
    expect(response.status).toBe(201);
    const values = saved.mock.calls[0][1];
    expect([values[3], values[5], values[6]]).toEqual([
      "Trusted",
      "approved",
      "tester-1",
    ]);
    // Only the hash is looked up, and the code is not stored or echoed.
    expect(JSON.stringify(lookups.mock.calls)).not.toContain(testerCode);
    expect(JSON.stringify(values)).not.toContain(testerCode);
    expect(await response.text()).not.toContain(testerCode);
  });

  test("accepts a tester code in any case", async () => {
    const hashes = [];
    for (const testerCode of ["EXAMPLE-CODE-0000", " example-Code-0000"]) {
      const { env, lookups } = createEnv({
        tester: { id: "tester-1", name: "Trusted" },
      });
      await handleRequest(post({ ...valid, testerCode }), env);
      hashes.push(lookups.mock.calls[1].slice(1));
    }
    expect(JSON.stringify(hashes[0])).toMatch(/[0-9a-f]{64}/);
    expect(hashes[0]).toEqual(hashes[1]);
  });

  test("refuses a wrong or revoked code instead of saving the test", async () => {
    const { env, run, lookups } = createEnv();
    const response = await handleRequest(
      post({ ...valid, testerCode: "EXAMPLE-CODE-0000" }),
      env,
    );
    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
    expect(lookups.mock.calls[1][0]).toContain("revoked = 0");
  });

  test("stores the sender's id only as a hash", async () => {
    const { env, saved } = createEnv();
    const clientId = "0b8c2a7e-6c0b-4d4e-9a49-6f1c6d2e5d11";
    await handleRequest(post({ ...valid, clientId }), env);
    const values = saved.mock.calls[0][1];
    expect(values[7]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(values)).not.toContain(clientId);
  });

  test("stops taking public tests when the review queue is full", async () => {
    const { env, run } = createEnv({ pending: 1000 });
    expect((await handleRequest(post(valid), env)).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
    const trusted = createEnv({
      pending: 1000,
      tester: { id: "tester-1", name: "Trusted" },
    });
    const body = { ...valid, testerCode: "EXAMPLE-CODE-0000" };
    expect((await handleRequest(post(body), trusted.env)).status).toBe(201);
  });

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
      (await handleRequest(post(valid, "https://evil.example"), blocked.env))
        .status,
    ).toBe(403);
    const limited = createEnv({ limited: true });
    expect((await handleRequest(post(valid), limited.env)).status).toBe(429);
    expect(limited.run).not.toHaveBeenCalled();
  });
});
