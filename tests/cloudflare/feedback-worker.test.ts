import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { handleRequest } from "@/cloudflare/feedback/src/index";
import { tarkovRecipes } from "@/data/recipes";
import type { RecipeSubmission } from "@/lib/recipe-submission";

type TestEnvironment = {
  env: Env;
  bindMock: ReturnType<typeof vi.fn>;
  limitMock: ReturnType<typeof vi.fn>;
  prepareMock: ReturnType<typeof vi.fn>;
  runMock: ReturnType<typeof vi.fn>;
};

const submission: RecipeSubmission = {
  submissionId: "b20cd771-a824-4538-854a-6ff12d1dfd95",
  gameMode: "pve",
  timerSeconds: 3960,
  sacrifices: [
    { id: "5d1b3a5d86f774252167ba22", name: "  Test sacrifice  ", quantity: 2 },
  ],
  rewards: [
    { id: "5d1b3a5d86f774252167ba23", name: "Test reward", quantity: 1 },
  ],
};

function submissionRequest(
  payload: unknown = submission,
  method = "POST",
  origin = "https://beta.cultistcircle.com",
) {
  return new Request("https://cultistcircle.com/api/recipe-submissions", {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "CF-Connecting-IP": "203.0.113.10",
    },
    ...(method === "POST" ? { body: JSON.stringify(payload) } : {}),
  });
}

describe("Special recipe submissions", () => {
  test.each([360, 3960, 39960, 666, 21355, 777])(
    "queues a %i-second recipe for private review",
    async (timerSeconds) => {
      const { env, bindMock, prepareMock } = createEnvironment();
      const response = await handleRequest(
        submissionRequest({ ...submission, timerSeconds }),
        env,
      );
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({
        success: true,
        id: submission.submissionId,
        status: "pending",
      });
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://beta.cultistcircle.com",
      );
      expect(prepareMock.mock.calls[0][0]).toContain(
        "ON CONFLICT(id) DO NOTHING",
      );
      expect(bindMock).toHaveBeenCalledWith(
        submission.submissionId,
        "pve",
        timerSeconds,
        JSON.stringify([
          { ...submission.sacrifices[0], name: "Test sacrifice" },
        ]),
        JSON.stringify(submission.rewards),
        expect.any(String),
      );
    },
  );

  test.each([
    { timerSeconds: 7200 },
    { timerSeconds: 10800 },
    { timerSeconds: 14400 },
    { timerSeconds: 18000 },
    { timerSeconds: 28800 },
    { timerSeconds: 21600 },
    { timerSeconds: 43200 },
    { timerSeconds: 50400 },
    { timerSeconds: 0 },
    { timerSeconds: 1.5 },
    { timerSeconds: 360000 },
    { sacrifices: [] },
    { rewards: [] },
    { gameMode: "unknown" },
    { submissionId: "bad-id" },
    { sacrifices: [{ ...submission.sacrifices[0], quantity: 6 }] },
    { rewards: [{ ...submission.rewards[0], quantity: -1 }] },
    { sacrifices: [submission.sacrifices[0], submission.sacrifices[0]] },
    { rewards: [{ ...submission.rewards[0], id: "not-an-item-id" }] },
    { status: "approved" },
  ])("rejects invalid or regular recipes: %j", async (change) => {
    const { env, prepareMock } = createEnvironment();
    const response = await handleRequest(
      submissionRequest({ ...submission, ...change }),
      env,
    );
    expect(response.status).toBe(400);
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test("does not expose the review queue and allows trusted preflights", async () => {
    const { env, prepareMock } = createEnvironment();
    expect(
      (await handleRequest(submissionRequest(undefined, "GET"), env)).status,
    ).toBe(405);
    expect(
      (await handleRequest(submissionRequest(undefined, "OPTIONS"), env))
        .status,
    ).toBe(204);
    expect(
      (
        await handleRequest(
          submissionRequest(undefined, "POST", "https://untrusted.example"),
          env,
        )
      ).status,
    ).toBe(403);
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test("enforces rate limits before writing", async () => {
    const { env, prepareMock } = createEnvironment({ rateLimitSuccess: false });
    const response = await handleRequest(submissionRequest(), env);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test("rejects oversized bodies", async () => {
    const { env, prepareMock } = createEnvironment();
    const response = await handleRequest(
      submissionRequest({ ...submission, extra: "x".repeat(9000) }),
      env,
    );
    expect(response.status).toBe(413);
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test("returns a retryable failure when storage fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { env } = createEnvironment({ insertSuccess: false });
    const response = await handleRequest(submissionRequest(), env);
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ success: false });
  });
});

function createEnvironment({
  rateLimitSuccess = true,
  insertSuccess = true,
  insertError,
}: {
  rateLimitSuccess?: boolean;
  insertSuccess?: boolean;
  insertError?: Error;
} = {}): TestEnvironment {
  const runMock = insertError
    ? vi.fn().mockRejectedValue(insertError)
    : vi.fn().mockResolvedValue({
        success: insertSuccess,
        meta: { last_row_id: 42 },
      });
  const bindMock = vi.fn(() => ({ run: runMock }));
  const prepareMock = vi.fn(() => ({ bind: bindMock }));
  const limitMock = vi.fn().mockResolvedValue({ success: rateLimitSuccess });

  const env: Env = {
    DB: {
      prepare: prepareMock as unknown as Env["DB"]["prepare"],
      batch: vi.fn(),
      exec: vi.fn(),
      withSession: vi.fn(),
      dump: vi.fn(),
    },
    FEEDBACK_RATE_LIMITER: { limit: limitMock },
    AUTH_ORIGIN: "https://api.cultistcircle.com",
    DISCORD_CLIENT_ID: "1211115429569761390",
  };

  return { env, bindMock, limitMock, prepareMock, runMock };
}

function makeRequest(
  body: string,
  {
    method = "POST",
    headers = {},
  }: { method?: string; headers?: HeadersInit } = {},
) {
  return new Request("https://cultistcircle.com/api/submit-feedback", {
    method,
    headers: {
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.10",
      Origin: "https://cultistcircle.com",
      ...headers,
    },
    ...(method === "POST" ? { body } : {}),
  });
}

describe("Cloudflare feedback Worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test.each(["Issue", "Feature", "Suggestion", "Recipe"])(
    "inserts trimmed %s feedback and preserves the response envelope",
    async (type) => {
      const { env, bindMock, limitMock, prepareMock } = createEnvironment();

      const response = await handleRequest(
        makeRequest(
          JSON.stringify({
            type,
            description: "  Add a clearer result panel  ",
            version: "  2.1.2  ",
          }),
        ),
        env,
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("access-control-allow-origin")).toBe(
        "https://cultistcircle.com",
      );
      await expect(response.json()).resolves.toEqual({
        success: true,
        data: [
          {
            id: 42,
            feedback_type: type,
            description: "Add a clearer result panel",
            app_version: "2.1.2",
            created_at: expect.any(String),
          },
        ],
      });
      expect(limitMock).toHaveBeenCalledWith({ key: "203.0.113.10" });
      expect(prepareMock).toHaveBeenCalledTimes(1);
      expect(bindMock).toHaveBeenCalledWith(
        type,
        "Add a clearer result panel",
        "2.1.2",
        expect.any(String),
      );
    },
  );

  test("stores a missing version as null", async () => {
    const { env, bindMock } = createEnvironment();

    const response = await handleRequest(
      makeRequest(
        JSON.stringify({ type: "Issue", description: "Something is broken" }),
      ),
      env,
    );

    expect(response.status).toBe(200);
    expect(bindMock).toHaveBeenCalledWith(
      "Issue",
      "Something is broken",
      null,
      expect.any(String),
    );
  });

  test.each([
    ["malformed JSON", "{"],
    [
      "invalid type",
      JSON.stringify({ type: "Other", description: "Valid text" }),
    ],
    ["short description", JSON.stringify({ type: "Issue", description: "x" })],
    [
      "empty version",
      JSON.stringify({
        type: "Issue",
        description: "Valid text",
        version: "  ",
      }),
    ],
  ])("returns 400 for %s", async (_label, body) => {
    const { env, prepareMock } = createEnvironment();

    const response = await handleRequest(makeRequest(body), env);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "Invalid feedback payload.",
    });
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test("rejects a non-JSON content type", async () => {
    const { env } = createEnvironment();

    const response = await handleRequest(
      makeRequest("plain text", { headers: { "Content-Type": "text/plain" } }),
      env,
    );

    expect(response.status).toBe(400);
  });

  test("rejects a declared oversized body", async () => {
    const { env, prepareMock } = createEnvironment();

    const response = await handleRequest(
      makeRequest("{}", { headers: { "Content-Length": "8193" } }),
      env,
    );

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "Feedback payload is too large.",
    });
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test("returns 405 without consuming the rate limit for unsupported methods", async () => {
    const { env, limitMock } = createEnvironment();

    const response = await handleRequest(
      makeRequest("", { method: "GET" }),
      env,
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(limitMock).not.toHaveBeenCalled();
  });

  test("answers an allowed CORS preflight without consuming the rate limit", async () => {
    const { env, limitMock } = createEnvironment();

    const response = await handleRequest(
      makeRequest("", { method: "OPTIONS" }),
      env,
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://cultistcircle.com",
    );
    expect(response.headers.get("access-control-allow-methods")).toBe("POST");
    expect(limitMock).not.toHaveBeenCalled();
  });

  test("rejects POST requests from an unapproved origin", async () => {
    const { env, limitMock } = createEnvironment();

    const response = await handleRequest(
      makeRequest(
        JSON.stringify({ type: "Issue", description: "Valid description" }),
        { headers: { Origin: "https://example.com" } },
      ),
      env,
    );

    expect(response.status).toBe(403);
    expect(limitMock).not.toHaveBeenCalled();
  });

  test("returns 404 outside the feedback route", async () => {
    const { env, limitMock } = createEnvironment();

    const response = await handleRequest(
      new Request("https://cultistcircle.com/api/other"),
      env,
    );

    expect(response.status).toBe(404);
    expect(limitMock).not.toHaveBeenCalled();
  });

  test("returns 429 with Retry-After when Cloudflare limits the client", async () => {
    const { env, prepareMock } = createEnvironment({ rateLimitSuccess: false });

    const response = await handleRequest(
      makeRequest(
        JSON.stringify({ type: "Recipe", description: "Add this recipe" }),
      ),
      env,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "Too many requests. Please try again shortly.",
    });
    expect(prepareMock).not.toHaveBeenCalled();
  });

  test.each([
    ["an unsuccessful result", { insertSuccess: false }],
    ["a rejected insert", { insertError: new Error("D1 unavailable") }],
  ])("returns 500 for %s", async (_label, options) => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const { env } = createEnvironment(options);

    const response = await handleRequest(
      makeRequest(
        JSON.stringify({ type: "Suggestion", description: "Valid suggestion" }),
      ),
      env,
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "Failed to submit feedback",
    });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });
});

describe("Cloudflare recipe feedback API", () => {
  const clientId = "123e4567-e89b-42d3-a456-426614174000";
  const regularRecipeId = tarkovRecipes.find(
    (recipe) => !recipe.modeRestriction,
  )!.id;
  const pvpOnlyRecipeId = tarkovRecipes.find(
    (recipe) => recipe.modeRestriction === "pvp-only",
  )!.id;
  const seasonOnlyRecipeId = tarkovRecipes.find(
    (recipe) => recipe.modeRestriction === "season-only",
  )!.id;

  function createRecipeEnvironment({
    batchSuccess = true,
    batchError,
    stats = {
      recipe_id: regularRecipeId,
      worked_count: 1,
      didnt_work_count: 0,
      last_worked_at: "2026-09-03T12:00:00.000Z",
      last_worked_mode: "pvp" as const,
      last_didnt_work_at: null,
      last_didnt_work_mode: null,
      worked_pvp: 1,
      worked_pve: 0,
      worked_season: 0,
      didnt_work_pvp: 0,
      didnt_work_pve: 0,
      didnt_work_season: 0,
      last_worked_pvp_at: null,
      last_worked_pve_at: null,
      last_worked_season_at: null,
      last_didnt_work_pvp_at: null,
      last_didnt_work_pve_at: null,
      last_didnt_work_season_at: null,
    },
  }: {
    batchSuccess?: boolean;
    batchError?: Error;
    stats?: {
      recipe_id: string;
      worked_count: number;
      didnt_work_count: number;
      last_worked_at: string | null;
      last_worked_mode: "pvp" | "pve" | "season" | null;
      last_didnt_work_at: string | null;
      last_didnt_work_mode: "pvp" | "pve" | "season" | null;
      worked_pvp: number;
      worked_pve: number;
      worked_season: number;
      didnt_work_pvp: number;
      didnt_work_pve: number;
      didnt_work_season: number;
      last_worked_pvp_at: string | null;
      last_worked_pve_at: string | null;
      last_worked_season_at: string | null;
      last_didnt_work_pvp_at: string | null;
      last_didnt_work_pve_at: string | null;
      last_didnt_work_season_at: string | null;
    };
  } = {}) {
    const batchMock = batchError
      ? vi.fn().mockRejectedValue(batchError)
      : vi.fn().mockResolvedValue([
          { success: batchSuccess, results: [] },
          { success: batchSuccess, results: [] },
          { success: batchSuccess, results: [stats] },
        ]);
    const limitMock = vi.fn().mockResolvedValue({ success: true });
    const prepareMock = vi.fn((query: string) => {
      const makeStatement = () => ({
        bind: vi.fn(() => makeStatement()),
        first: vi.fn().mockResolvedValue(stats),
        all: vi.fn().mockResolvedValue({
          success: true,
          results: [stats],
          meta: {},
        }),
        run: vi.fn().mockResolvedValue({ success: true, meta: {} }),
        raw: vi.fn().mockResolvedValue([]),
      });
      return makeStatement();
    });

    const env = {
      DB: {
        prepare: prepareMock,
        batch: batchMock,
        exec: vi.fn(),
        withSession: vi.fn(),
        dump: vi.fn(),
      },
      FEEDBACK_RATE_LIMITER: { limit: limitMock },
      AUTH_ORIGIN: "https://api.cultistcircle.com",
      DISCORD_CLIENT_ID: "1211115429569761390",
    } as Env;

    return { env, batchMock, limitMock, prepareMock };
  }

  function makeRecipeRequest(
    method: "GET" | "POST" | "OPTIONS",
    body?: unknown,
    origin = "https://beta.cultistcircle.com",
  ) {
    return new Request("https://example.workers.dev/api/recipe-feedback", {
      method,
      headers: {
        Origin: origin,
        "CF-Connecting-IP": "203.0.113.20",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  test("returns all recipe totals in one cacheable request for beta", async () => {
    const { env, limitMock, prepareMock } = createRecipeEnvironment();

    const response = await handleRequest(makeRecipeRequest("GET"), env);

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://beta.cultistcircle.com",
    );
    expect(response.headers.get("cache-control")).toContain("max-age=30");
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: {
        [regularRecipeId]: {
          workedCount: 1,
          didntWorkCount: 0,
          lastWorkedAt: "2026-09-03T12:00:00.000Z",
          lastWorkedMode: "pvp",
          lastDidntWorkAt: null,
          lastDidntWorkMode: null,
          modes: {
            pvp: {
              worked: 1,
              didntWork: 0,
              lastWorkedAt: null,
              lastDidntWorkAt: null,
            },
            pve: {
              worked: 0,
              didntWork: 0,
              lastWorkedAt: null,
              lastDidntWorkAt: null,
            },
            season: {
              worked: 0,
              didntWork: 0,
              lastWorkedAt: null,
              lastDidntWorkAt: null,
            },
          },
        },
      },
    });
    expect(prepareMock).toHaveBeenCalledTimes(1);
    expect(limitMock).not.toHaveBeenCalled();
    expect(
      prepareMock.mock.calls.some(([query]) =>
        /FROM recipe_feedback(?!_stats)/.test(String(query)),
      ),
    ).toBe(false);
    expect(
      prepareMock.mock.calls.some(([query]) =>
        String(query).includes("GROUP BY"),
      ),
    ).toBe(false);
  });

  test("serves materialized per-mode recency without touching raw votes", async () => {
    const { env } = createRecipeEnvironment({
      stats: {
        recipe_id: regularRecipeId,
        worked_count: 2,
        didnt_work_count: 1,
        last_worked_at: "2026-09-03T12:00:00.000Z",
        last_worked_mode: "pve",
        last_didnt_work_at: "2026-09-04T12:00:00.000Z",
        last_didnt_work_mode: "season",
        worked_pvp: 1,
        worked_pve: 1,
        worked_season: 0,
        didnt_work_pvp: 0,
        didnt_work_pve: 0,
        didnt_work_season: 1,
        last_worked_pvp_at: "2026-09-02T12:00:00.000Z",
        last_worked_pve_at: "2026-09-03T12:00:00.000Z",
        last_worked_season_at: null,
        last_didnt_work_pvp_at: null,
        last_didnt_work_pve_at: null,
        last_didnt_work_season_at: "2026-09-04T12:00:00.000Z",
      },
    });

    const response = await handleRequest(makeRecipeRequest("GET"), env);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: {
        [regularRecipeId]: {
          workedCount: 2,
          didntWorkCount: 1,
          lastWorkedAt: "2026-09-03T12:00:00.000Z",
          lastWorkedMode: "pve",
          lastDidntWorkAt: "2026-09-04T12:00:00.000Z",
          lastDidntWorkMode: "season",
          modes: {
            pvp: {
              worked: 1,
              didntWork: 0,
              lastWorkedAt: "2026-09-02T12:00:00.000Z",
              lastDidntWorkAt: null,
            },
            pve: {
              worked: 1,
              didntWork: 0,
              lastWorkedAt: "2026-09-03T12:00:00.000Z",
              lastDidntWorkAt: null,
            },
            season: {
              worked: 0,
              didntWork: 1,
              lastWorkedAt: null,
              lastDidntWorkAt: "2026-09-04T12:00:00.000Z",
            },
          },
        },
      },
    });
  });

  test("writes a new vote and returns authoritative totals", async () => {
    const { env, batchMock, limitMock } = createRecipeEnvironment();

    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "worked",
        gameMode: "pvp",
        clientId,
      }),
      env,
    );

    expect(response.status).toBe(200);
    expect(limitMock).toHaveBeenCalledWith({ key: "recipe:203.0.113.20" });
    expect(batchMock).toHaveBeenCalledTimes(1);
    expect(batchMock.mock.calls[0][0]).toHaveLength(3);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: {
        recipeId: regularRecipeId,
        stats: {
          workedCount: 1,
          didntWorkCount: 0,
          lastWorkedAt: "2026-09-03T12:00:00.000Z",
          lastWorkedMode: "pvp",
          lastDidntWorkAt: null,
          lastDidntWorkMode: null,
          modes: {
            pvp: {
              worked: 1,
              didntWork: 0,
              lastWorkedAt: null,
              lastDidntWorkAt: null,
            },
            pve: {
              worked: 0,
              didntWork: 0,
              lastWorkedAt: null,
              lastDidntWorkAt: null,
            },
            season: {
              worked: 0,
              didntWork: 0,
              lastWorkedAt: null,
              lastDidntWorkAt: null,
            },
          },
        },
        userVote: "worked",
        userMode: "pvp",
      },
    });
  });

  test("guards unchanged rows while rebuilding totals in the same transaction", async () => {
    const { env, batchMock, prepareMock } = createRecipeEnvironment();

    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "worked",
        gameMode: "pvp",
        clientId,
      }),
      env,
    );

    expect(response.status).toBe(200);
    expect(batchMock).toHaveBeenCalledTimes(1);
    expect(
      prepareMock.mock.calls.some(([query]) =>
        String(query).includes("SELECT vote, game_mode"),
      ),
    ).toBe(false);
    expect(
      prepareMock.mock.calls.some(([query]) =>
        String(query).includes("GROUP BY"),
      ),
    ).toBe(false);
    expect(String(prepareMock.mock.calls[0][0])).toContain(
      "WHERE recipe_feedback.vote IS NOT excluded.vote",
    );
    const rebuildQuery: string = prepareMock.mock.calls
      .map((call) => String(call[0]))
      .find((query) => query.includes("INSERT INTO recipe_feedback_stats"))!;
    expect(rebuildQuery).toContain("last_didnt_work_at");
    expect(rebuildQuery).toContain("last_didnt_work_mode");
    expect(rebuildQuery).toContain("last_worked_pvp_at");
    expect(rebuildQuery).toContain("last_didnt_work_season_at");
  });

  test("accepts a game mode and stores it with the vote", async () => {
    const { env, batchMock, prepareMock } = createRecipeEnvironment();

    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "didnt_work",
        gameMode: "pve",
        clientId,
      }),
      env,
    );

    expect(response.status).toBe(200);
    expect(batchMock).toHaveBeenCalledTimes(1);
    const insertQuery: string = prepareMock.mock.calls
      .map((call) => String(call[0]))
      .find((query) => query.includes("INSERT INTO recipe_feedback"))!;
    expect(insertQuery).toContain("game_mode");
  });

  test("rejects an invalid game mode", async () => {
    const { env, batchMock } = createRecipeEnvironment();
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "worked",
        gameMode: "coop",
        clientId,
      }),
      env,
    );

    expect(response.status).toBe(400);
    expect(batchMock).not.toHaveBeenCalled();
  });

  test("requires a game mode for every non-null report", async () => {
    const { env, batchMock } = createRecipeEnvironment();
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "worked",
        clientId,
      }),
      env,
    );
    expect(response.status).toBe(400);
    expect(batchMock).not.toHaveBeenCalled();
  });

  test("requires removals to omit their game mode", async () => {
    const { env, batchMock } = createRecipeEnvironment();
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: null,
        gameMode: "pvp",
        clientId,
      }),
      env,
    );
    expect(response.status).toBe(400);
    expect(batchMock).not.toHaveBeenCalled();
  });

  test("enforces PVP-only recipe restrictions", async () => {
    const blocked = createRecipeEnvironment();
    const blockedResponse = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: pvpOnlyRecipeId,
        vote: "worked",
        gameMode: "pve",
        clientId,
      }),
      blocked.env,
    );
    expect(blockedResponse.status).toBe(400);
    expect(blocked.batchMock).not.toHaveBeenCalled();

    const allowed = createRecipeEnvironment();
    const allowedResponse = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: pvpOnlyRecipeId,
        vote: "worked",
        gameMode: "pvp",
        clientId,
      }),
      allowed.env,
    );
    expect(allowedResponse.status).toBe(200);
    expect(allowed.batchMock).toHaveBeenCalledTimes(1);
  });

  test("enforces PVP Season-only recipe restrictions", async () => {
    for (const gameMode of ["pvp", "pve"]) {
      const blocked = createRecipeEnvironment();
      const blockedResponse = await handleRequest(
        makeRecipeRequest("POST", {
          recipeId: seasonOnlyRecipeId,
          vote: "worked",
          gameMode,
          clientId,
        }),
        blocked.env,
      );
      expect(blockedResponse.status).toBe(400);
      expect(blocked.batchMock).not.toHaveBeenCalled();
    }

    const allowed = createRecipeEnvironment();
    const allowedResponse = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: seasonOnlyRecipeId,
        vote: "worked",
        gameMode: "season",
        clientId,
      }),
      allowed.env,
    );
    expect(allowedResponse.status).toBe(200);
    expect(allowed.batchMock).toHaveBeenCalledTimes(1);
  });

  test("shows only PVP Season reports for a PVP Season-only recipe", async () => {
    const stats = {
      recipe_id: seasonOnlyRecipeId,
      worked_count: 77,
      didnt_work_count: 462,
      last_worked_at: "2026-10-28T10:00:00.000Z",
      last_worked_mode: "pve" as const,
      last_didnt_work_at: "2026-10-28T11:00:00.000Z",
      last_didnt_work_mode: "pvp" as const,
      worked_pvp: 9,
      worked_pve: 28,
      worked_season: 40,
      didnt_work_pvp: 74,
      didnt_work_pve: 294,
      didnt_work_season: 94,
      last_worked_pvp_at: "2026-10-20T00:00:00.000Z",
      last_worked_pve_at: "2026-10-28T10:00:00.000Z",
      last_worked_season_at: "2026-10-27T00:00:00.000Z",
      last_didnt_work_pvp_at: "2026-10-28T11:00:00.000Z",
      last_didnt_work_pve_at: "2026-10-26T00:00:00.000Z",
      last_didnt_work_season_at: "2026-10-25T00:00:00.000Z",
    };
    const emptyMode = {
      worked: 0,
      didntWork: 0,
      lastWorkedAt: null,
      lastDidntWorkAt: null,
    };
    const expected = {
      workedCount: 40,
      didntWorkCount: 94,
      lastWorkedAt: "2026-10-27T00:00:00.000Z",
      lastWorkedMode: "season",
      lastDidntWorkAt: "2026-10-25T00:00:00.000Z",
      lastDidntWorkMode: "season",
      modes: {
        pvp: emptyMode,
        pve: emptyMode,
        season: {
          worked: 40,
          didntWork: 94,
          lastWorkedAt: "2026-10-27T00:00:00.000Z",
          lastDidntWorkAt: "2026-10-25T00:00:00.000Z",
        },
      },
    };

    const list = createRecipeEnvironment({ stats });
    const listResponse = await handleRequest(
      makeRecipeRequest("GET"),
      list.env,
    );
    await expect(listResponse.json()).resolves.toEqual({
      success: true,
      data: { [seasonOnlyRecipeId]: expected },
    });

    const vote = createRecipeEnvironment({ stats });
    const voteResponse = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: seasonOnlyRecipeId,
        vote: "worked",
        gameMode: "season",
        clientId,
      }),
      vote.env,
    );
    await expect(voteResponse.json()).resolves.toMatchObject({
      data: { stats: expected },
    });
  });

  test("removes a report and rebuilds totals atomically", async () => {
    const { env, batchMock, prepareMock } = createRecipeEnvironment();
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: null,
        clientId,
      }),
      env,
    );
    expect(response.status).toBe(200);
    expect(batchMock.mock.calls[0][0]).toHaveLength(3);
    expect(String(prepareMock.mock.calls[0][0])).toContain(
      "DELETE FROM recipe_feedback",
    );
    await expect(response.json()).resolves.toMatchObject({
      data: { userVote: null, userMode: null },
    });
  });

  test.each([
    ["an unsuccessful transaction", { batchSuccess: false }],
    ["a rejected transaction", { batchError: new Error("D1 unavailable") }],
  ])("returns 500 for %s", async (_label, options) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { env } = createRecipeEnvironment(options);
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "didnt_work",
        gameMode: "season",
        clientId,
      }),
      env,
    );
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: "Failed to save recipe feedback",
    });
  });

  test("rejects an unknown but well-shaped recipe ID", async () => {
    const { env, batchMock } = createRecipeEnvironment();
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: "recipe-fake",
        vote: "worked",
        gameMode: "pvp",
        clientId,
      }),
      env,
    );

    expect(response.status).toBe(400);
    expect(batchMock).not.toHaveBeenCalled();
  });

  test("rejects a malformed client ID", async () => {
    const { env, batchMock } = createRecipeEnvironment();
    const response = await handleRequest(
      makeRecipeRequest("POST", {
        recipeId: regularRecipeId,
        vote: "worked",
        gameMode: "pvp",
        clientId: "not-a-uuid",
      }),
      env,
    );
    expect(response.status).toBe(400);
    expect(batchMock).not.toHaveBeenCalled();
  });

  test("advertises both recipe methods in CORS preflight", async () => {
    const { env, limitMock } = createRecipeEnvironment();
    const response = await handleRequest(makeRecipeRequest("OPTIONS"), env);

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-methods")).toBe(
      "GET, POST",
    );
    expect(limitMock).not.toHaveBeenCalled();
  });
});
