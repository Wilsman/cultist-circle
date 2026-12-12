import { recipeSubmissionSchema } from "../../../lib/recipe-submission";
import { baseValueTestSchema } from "../../../lib/base-value-submission";
import {
  getAllowedOrigin,
  getRateLimitKey,
  jsonResponse,
  sha256Hex,
  type JsonRecord,
} from "./http";
import { getLabUser, handleLabAuth } from "./lab-auth";

const FEEDBACK_PATH = "/api/submit-feedback";
const BASE_VALUE_LAB_PATH = "/api/base-value-lab";
// The page solves every test in the browser; this caps one GET's size.
const BASE_VALUE_MAX_TESTS = 5000;
// Public tests wait for review; this stops the queue growing without end.
const BASE_VALUE_MAX_PENDING = 1000;
// Keeps one account from filling that queue.
const BASE_VALUE_MAX_PENDING_EACH = 20;
const RECIPE_SUBMISSIONS_PATH = "/api/recipe-submissions";
const RECIPE_FEEDBACK_PATH = "/api/recipe-feedback";
const PUBLIC_RECIPES_PATH = "/api/recipes";
const PUBLIC_ENDPOINTS_PATH = "/api/endpoints";
// The public endpoint shares one cached vote read per colo, whatever the query.
const PUBLIC_RECIPES_CACHE_KEY = "https://cache.internal/public-recipe-votes";
const PUBLIC_RECIPES_CACHE_SECONDS = 60;
const MAX_BODY_BYTES = 8 * 1024;
const RATE_LIMIT_SECONDS = 60;
const FEEDBACK_TYPES = ["Issue", "Feature", "Suggestion", "Recipe"] as const;
const RECIPE_VOTES = ["worked", "didnt_work"] as const;
const RECIPE_GAME_MODES = ["pvp", "pve", "season"] as const;
const CLIENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type FeedbackType = (typeof FEEDBACK_TYPES)[number];
type RecipeVote = (typeof RECIPE_VOTES)[number];
type RecipeGameMode = (typeof RECIPE_GAME_MODES)[number];

const RECIPE_CATALOG = new Map(
  tarkovRecipes.map((recipe) => [recipe.id, recipe.modeRestriction] as const),
);

type FeedbackPayload = {
  type: FeedbackType;
  description: string;
  version?: string;
};

type RecipeFeedbackPayload = {
  recipeId: string;
  vote: RecipeVote | null;
  clientId: string;
  gameMode: RecipeGameMode | null;
};

type RecipeFeedbackModeCounts = {
  worked: number;
  didntWork: number;
  lastWorkedAt: string | null;
  lastDidntWorkAt: string | null;
};

type RecipeFeedbackStats = {
  workedCount: number;
  didntWorkCount: number;
  lastWorkedAt: string | null;
  lastWorkedMode: RecipeGameMode | null;
  lastDidntWorkAt: string | null;
  lastDidntWorkMode: RecipeGameMode | null;
  modes: Record<RecipeGameMode, RecipeFeedbackModeCounts>;
};

type RecipeStatsRow = {
  recipe_id: string;
  worked_count: number;
  didnt_work_count: number;
  last_worked_at: string | null;
  last_worked_mode: RecipeGameMode | null;
  last_didnt_work_at: string | null;
  last_didnt_work_mode: RecipeGameMode | null;
  worked_pvp: number | null;
  worked_pve: number | null;
  worked_season: number | null;
  didnt_work_pvp: number | null;
  didnt_work_pve: number | null;
  didnt_work_season: number | null;
  last_worked_pvp_at: string | null;
  last_worked_pve_at: string | null;
  last_worked_season_at: string | null;
  last_didnt_work_pvp_at: string | null;
  last_didnt_work_pve_at: string | null;
  last_didnt_work_season_at: string | null;
};

async function readBoundedBody(request: Request): Promise<string | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
    return null;
  }

  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = "";
  let bytesRead = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      bytesRead += value.byteLength;
      if (bytesRead > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }

      body += decoder.decode(value, { stream: true });
    }

    body += decoder.decode();
    return body;
  } finally {
    reader.releaseLock();
  }
}

function parseFeedbackPayload(value: unknown): FeedbackPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const payload = value as JsonRecord;
  if (
    typeof payload.type !== "string" ||
    !FEEDBACK_TYPES.includes(payload.type as FeedbackType) ||
    typeof payload.description !== "string"
  ) {
    return null;
  }

  const description = payload.description.trim();
  if (description.length < 3 || description.length > 2000) {
    return null;
  }

  if (payload.version !== undefined && typeof payload.version !== "string") {
    return null;
  }

  const version = payload.version?.trim();
  if (version !== undefined && (version.length < 1 || version.length > 64)) {
    return null;
  }

  return {
    type: payload.type as FeedbackType,
    description,
    ...(version ? { version } : {}),
  };
}

function parseRecipeFeedbackPayload(
  value: unknown,
): RecipeFeedbackPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const payload = value as JsonRecord;
  const recipeRestriction =
    typeof payload.recipeId === "string"
      ? RECIPE_CATALOG.get(payload.recipeId)
      : undefined;
  if (
    typeof payload.recipeId !== "string" ||
    !RECIPE_CATALOG.has(payload.recipeId) ||
    (payload.vote !== null &&
      (typeof payload.vote !== "string" ||
        !RECIPE_VOTES.includes(payload.vote as RecipeVote))) ||
    (payload.gameMode !== undefined &&
      payload.gameMode !== null &&
      (typeof payload.gameMode !== "string" ||
        !RECIPE_GAME_MODES.includes(payload.gameMode as RecipeGameMode))) ||
    (payload.vote !== null &&
      (payload.gameMode === undefined || payload.gameMode === null)) ||
    (payload.vote === null &&
      payload.gameMode !== undefined &&
      payload.gameMode !== null) ||
    (payload.vote !== null &&
      recipeRestriction !== undefined &&
      payload.gameMode !== RESTRICTED_RECIPE_MODE[recipeRestriction]) ||
    typeof payload.clientId !== "string" ||
    !CLIENT_ID_PATTERN.test(payload.clientId)
  ) {
    return null;
  }

  return {
    recipeId: payload.recipeId,
    vote: payload.vote as RecipeVote | null,
    clientId: payload.clientId,
    gameMode: (payload.gameMode ?? null) as RecipeGameMode | null,
  };
}

function mapRecipeStats(
  recipeId: string,
  row: RecipeStatsRow | null,
): RecipeFeedbackStats {
  const modes = {
    pvp: {
      worked: Number(row?.worked_pvp ?? 0),
      didntWork: Number(row?.didnt_work_pvp ?? 0),
      lastWorkedAt: row?.last_worked_pvp_at ?? null,
      lastDidntWorkAt: row?.last_didnt_work_pvp_at ?? null,
    },
    pve: {
      worked: Number(row?.worked_pve ?? 0),
      didntWork: Number(row?.didnt_work_pve ?? 0),
      lastWorkedAt: row?.last_worked_pve_at ?? null,
      lastDidntWorkAt: row?.last_didnt_work_pve_at ?? null,
    },
    season: {
      worked: Number(row?.worked_season ?? 0),
      didntWork: Number(row?.didnt_work_season ?? 0),
      lastWorkedAt: row?.last_worked_season_at ?? null,
      lastDidntWorkAt: row?.last_didnt_work_season_at ?? null,
    },
  } satisfies RecipeFeedbackStats["modes"];

  // Mode-restricted recipes only show reports from the mode they work in.
  // Votes from other modes stay in D1 but are left out of what players see.
  const restriction = RECIPE_CATALOG.get(recipeId);
  if (restriction) {
    const allowedMode = RESTRICTED_RECIPE_MODE[restriction];
    const allowed = modes[allowedMode];
    const empty = {
      worked: 0,
      didntWork: 0,
      lastWorkedAt: null,
      lastDidntWorkAt: null,
    };
    return {
      workedCount: allowed.worked,
      didntWorkCount: allowed.didntWork,
      lastWorkedAt: allowed.lastWorkedAt,
      lastWorkedMode: allowed.lastWorkedAt ? allowedMode : null,
      lastDidntWorkAt: allowed.lastDidntWorkAt,
      lastDidntWorkMode: allowed.lastDidntWorkAt ? allowedMode : null,
      modes: {
        pvp: { ...empty },
        pve: { ...empty },
        season: { ...empty },
        [allowedMode]: allowed,
      },
    };
  }

  return {
    workedCount: Number(row?.worked_count ?? 0),
    didntWorkCount: Number(row?.didnt_work_count ?? 0),
    lastWorkedAt: row?.last_worked_at ?? null,
    lastWorkedMode: row?.last_worked_mode ?? null,
    lastDidntWorkAt: row?.last_didnt_work_at ?? null,
    lastDidntWorkMode: row?.last_didnt_work_mode ?? null,
    modes,
  };
}

const RECIPE_STATS_COLUMNS = `recipe_id, worked_count, didnt_work_count, last_worked_at, last_worked_mode,
   last_didnt_work_at, last_didnt_work_mode,
   worked_pvp, worked_pve, worked_season,
   didnt_work_pvp, didnt_work_pve, didnt_work_season,
   last_worked_pvp_at, last_worked_pve_at, last_worked_season_at,
   last_didnt_work_pvp_at, last_didnt_work_pve_at, last_didnt_work_season_at`;

async function handleRecipeFeedback(
  request: Request,
  env: Env,
): Promise<Response> {
  const origin = getAllowedOrigin(request);

  if (request.method === "OPTIONS") {
    if (!origin) {
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    }

    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      },
    });
  }

  if (request.method === "GET") {
    if (request.headers.has("origin") && !origin) {
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    }

    try {
      // All recency timestamps are materialized in recipe_feedback_stats by
      // the write path, so this stays a bounded scan of one small table no
      // matter how many raw votes accumulate.
      const result = await env.DB.prepare(
        `SELECT ${RECIPE_STATS_COLUMNS}
         FROM recipe_feedback_stats`,
      ).all<RecipeStatsRow>();
      const data = Object.fromEntries(
        result.results.map((row) => [
          row.recipe_id,
          mapRecipeStats(row.recipe_id, row),
        ]),
      );

      return jsonResponse(
        { success: true, data },
        200,
        {
          "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
          "CDN-Cache-Control": "public, max-age=60",
        },
        origin ?? undefined,
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "recipe_feedback_read_failed",
          error: error instanceof Error ? error.message : "Unknown error",
        }),
      );
      return jsonResponse(
        { success: false, error: "Failed to load recipe feedback" },
        500,
        undefined,
        origin ?? undefined,
      );
    }
  }

  if (request.method !== "POST") {
    return jsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      { Allow: "GET, POST" },
      origin ?? undefined,
    );
  }

  if (!origin) {
    return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
  }

  const rateLimit = await env.FEEDBACK_RATE_LIMITER.limit({
    key: `recipe:${getRateLimitKey(request, env)}`,
  });
  if (!rateLimit.success) {
    return jsonResponse(
      { success: false, error: "Too many requests. Please try again shortly." },
      429,
      { "Retry-After": String(RATE_LIMIT_SECONDS) },
      origin,
    );
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    return jsonResponse(
      { success: false, error: "Invalid recipe feedback payload." },
      400,
      undefined,
      origin,
    );
  }

  const body = await readBoundedBody(request);
  if (body === null) {
    return jsonResponse(
      { success: false, error: "Recipe feedback payload is too large." },
      413,
      undefined,
      origin,
    );
  }

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(body);
  } catch {
    return jsonResponse(
      { success: false, error: "Invalid recipe feedback payload." },
      400,
      undefined,
      origin,
    );
  }

  const payload = parseRecipeFeedbackPayload(rawPayload);
  if (!payload) {
    return jsonResponse(
      { success: false, error: "Invalid recipe feedback payload." },
      400,
      undefined,
      origin,
    );
  }

  const clientHash = await sha256Hex(payload.clientId);
  const updatedAt = new Date().toISOString();

  try {
    const mutation = payload.vote
      ? env.DB.prepare(
          `INSERT INTO recipe_feedback
             (recipe_id, client_hash, vote, game_mode, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(recipe_id, client_hash) DO UPDATE SET
             vote = excluded.vote,
             game_mode = excluded.game_mode,
             updated_at = excluded.updated_at
           WHERE recipe_feedback.vote IS NOT excluded.vote
              OR recipe_feedback.game_mode IS NOT excluded.game_mode`,
        ).bind(
          payload.recipeId,
          clientHash,
          payload.vote,
          payload.gameMode,
          updatedAt,
        )
      : env.DB.prepare(
          `DELETE FROM recipe_feedback
           WHERE recipe_id = ? AND client_hash = ?`,
        ).bind(payload.recipeId, clientHash);

    const rebuildAggregate = env.DB.prepare(
      `INSERT INTO recipe_feedback_stats
         (recipe_id, worked_count, didnt_work_count, last_worked_at, last_worked_mode,
          last_didnt_work_at, last_didnt_work_mode,
          worked_pvp, worked_pve, worked_season,
          didnt_work_pvp, didnt_work_pve, didnt_work_season,
          last_worked_pvp_at, last_worked_pve_at, last_worked_season_at,
          last_didnt_work_pvp_at, last_didnt_work_pve_at, last_didnt_work_season_at)
       SELECT ?,
         COALESCE(SUM(CASE WHEN vote = 'worked' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN vote = 'didnt_work' THEN 1 ELSE 0 END), 0),
         MAX(CASE WHEN vote = 'worked' THEN updated_at END),
         (SELECT latest.game_mode
            FROM recipe_feedback AS latest
           WHERE latest.recipe_id = ? AND latest.vote = 'worked'
           ORDER BY latest.updated_at DESC
           LIMIT 1),
         MAX(CASE WHEN vote = 'didnt_work' THEN updated_at END),
         (SELECT latest.game_mode
            FROM recipe_feedback AS latest
           WHERE latest.recipe_id = ? AND latest.vote = 'didnt_work'
           ORDER BY latest.updated_at DESC
           LIMIT 1),
         COALESCE(SUM(CASE WHEN vote = 'worked' AND game_mode = 'pvp' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN vote = 'worked' AND game_mode = 'pve' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN vote = 'worked' AND game_mode = 'season' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN vote = 'didnt_work' AND game_mode = 'pvp' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN vote = 'didnt_work' AND game_mode = 'pve' THEN 1 ELSE 0 END), 0),
         COALESCE(SUM(CASE WHEN vote = 'didnt_work' AND game_mode = 'season' THEN 1 ELSE 0 END), 0),
         MAX(CASE WHEN vote = 'worked' AND game_mode = 'pvp' THEN updated_at END),
         MAX(CASE WHEN vote = 'worked' AND game_mode = 'pve' THEN updated_at END),
         MAX(CASE WHEN vote = 'worked' AND game_mode = 'season' THEN updated_at END),
         MAX(CASE WHEN vote = 'didnt_work' AND game_mode = 'pvp' THEN updated_at END),
         MAX(CASE WHEN vote = 'didnt_work' AND game_mode = 'pve' THEN updated_at END),
         MAX(CASE WHEN vote = 'didnt_work' AND game_mode = 'season' THEN updated_at END)
       FROM recipe_feedback
       WHERE recipe_id = ?
       ON CONFLICT(recipe_id) DO UPDATE SET
         worked_count = excluded.worked_count,
         didnt_work_count = excluded.didnt_work_count,
         last_worked_at = excluded.last_worked_at,
         last_worked_mode = excluded.last_worked_mode,
         last_didnt_work_at = excluded.last_didnt_work_at,
         last_didnt_work_mode = excluded.last_didnt_work_mode,
         worked_pvp = excluded.worked_pvp,
         worked_pve = excluded.worked_pve,
         worked_season = excluded.worked_season,
         didnt_work_pvp = excluded.didnt_work_pvp,
         didnt_work_pve = excluded.didnt_work_pve,
         didnt_work_season = excluded.didnt_work_season,
         last_worked_pvp_at = excluded.last_worked_pvp_at,
         last_worked_pve_at = excluded.last_worked_pve_at,
         last_worked_season_at = excluded.last_worked_season_at,
         last_didnt_work_pvp_at = excluded.last_didnt_work_pvp_at,
         last_didnt_work_pve_at = excluded.last_didnt_work_pve_at,
         last_didnt_work_season_at = excluded.last_didnt_work_season_at`,
    ).bind(
      payload.recipeId,
      payload.recipeId,
      payload.recipeId,
      payload.recipeId,
    );
    const readAggregate = env.DB.prepare(
      `SELECT ${RECIPE_STATS_COLUMNS}
       FROM recipe_feedback_stats
       WHERE recipe_id = ?`,
    ).bind(payload.recipeId);

    const results = await env.DB.batch<RecipeStatsRow>([
      mutation,
      rebuildAggregate,
      readAggregate,
    ]);
    if (results.some((result) => !result.success)) {
      throw new Error("D1 recipe feedback transaction was unsuccessful");
    }
    const stats = mapRecipeStats(
      payload.recipeId,
      results[2]?.results?.[0] ?? null,
    );
    return jsonResponse(
      {
        success: true,
        data: {
          recipeId: payload.recipeId,
          stats,
          userVote: payload.vote,
          userMode: payload.vote ? payload.gameMode : null,
        },
      },
      200,
      undefined,
      origin,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "recipe_feedback_update_failed",
        recipeId: payload.recipeId,
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return jsonResponse(
      { success: false, error: "Failed to save recipe feedback" },
      500,
      undefined,
      origin,
    );
  }
}

type BaseValueRow = {
  data_json: string;
  source?: string;
  contributor?: string | null;
};

function parseRows(rows: BaseValueRow[]): JsonRecord[] {
  return rows.flatMap((row) => {
    try {
      const data = JSON.parse(row.data_json) as JsonRecord;
      return [
        row.source
          ? {
              ...data,
              source: row.source,
              contributor: row.contributor ?? undefined,
            }
          : data,
      ];
    } catch {
      return [];
    }
  });
}

// Base Value Lab page: GET the shared subjects and approved tests, POST a test.
// Sending needs a Discord login. A trusted account's tests are approved at
// once; the rest wait for review.
async function handleBaseValueLab(
  request: Request,
  env: Env,
): Promise<Response> {
  const origin = getAllowedOrigin(request);

  if (request.method === "OPTIONS") {
    if (!origin) {
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    }
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      },
    });
  }

  if (request.method === "GET") {
    if (request.headers.has("origin") && !origin) {
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    }
    try {
      const [subjects, tests] = await env.DB.batch<BaseValueRow>([
        env.DB.prepare(
          `SELECT data_json FROM base_value_subjects
           WHERE hidden = 0 ORDER BY created_at`,
        ),
        env.DB.prepare(
          `SELECT data_json, source, contributor FROM base_value_tests
           WHERE hidden = 0 AND status = 'approved'
           ORDER BY created_at DESC LIMIT ?`,
        ).bind(BASE_VALUE_MAX_TESTS),
      ]);
      return jsonResponse(
        {
          success: true,
          data: {
            acceptsPredictions: true,
            acceptsPublicTests: true,
            subjects: parseRows(subjects?.results ?? []),
            tests: parseRows(tests?.results ?? []),
          },
        },
        200,
        { "Cache-Control": "public, max-age=10" },
        origin ?? undefined,
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "base_value_read_failed",
          error: error instanceof Error ? error.message : "Unknown error",
        }),
      );
      return jsonResponse(
        { success: false, error: "Failed to load the lab." },
        500,
        undefined,
        origin ?? undefined,
      );
    }
  }

  if (request.method !== "POST") {
    return jsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      { Allow: "GET, POST" },
      origin ?? undefined,
    );
  }
  if (!origin) {
    return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
  }

  const rateLimit = await env.FEEDBACK_RATE_LIMITER.limit({
    key: `bvl:${getRateLimitKey(request, env)}`,
  });
  if (!rateLimit.success) {
    return jsonResponse(
      { success: false, error: "Too many requests. Please try again shortly." },
      429,
      { "Retry-After": String(RATE_LIMIT_SECONDS) },
      origin,
    );
  }

  const invalid = () =>
    jsonResponse(
      { success: false, error: "Invalid test." },
      400,
      undefined,
      origin,
    );
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) return invalid();
  const body = await readBoundedBody(request);
  if (body === null) {
    return jsonResponse(
      { success: false, error: "Test is too large." },
      413,
      undefined,
      origin,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return invalid();
  }
  const parsed = baseValueTestSchema.safeParse(raw);
  if (!parsed.success) return invalid();
  const payload = parsed.data;

  try {
    const ids = payload.entries.map((e) => e.subjectId);
    const known = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM base_value_subjects
       WHERE mode = ? AND hidden = 0 AND id IN (${ids.map(() => "?").join(", ")})`,
    )
      .bind(payload.mode, ...ids)
      .first<{ n: number }>();
    if (Number(known?.n ?? 0) !== ids.length) {
      return jsonResponse(
        { success: false, error: "That item is no longer being tested." },
        400,
        undefined,
        origin,
      );
    }

    const user = await getLabUser(request, env);
    let tester = user?.tester ?? null;
    // Codes came before Discord login. The first test sent with both moves the
    // tester to their account, and the code is no longer needed.
    if (!tester && payload.testerCode) {
      const codeHash = await sha256Hex(payload.testerCode);
      tester = await env.DB.prepare(
        `SELECT id, name FROM base_value_testers
         WHERE code_hash = ? AND revoked = 0`,
      )
        .bind(codeHash)
        .first<{ id: string; name: string }>();
      // Not saved as pending, so a trusted tester notices the bad code.
      if (!tester) {
        return jsonResponse(
          { success: false, error: "That tester code is not valid." },
          401,
          undefined,
          origin,
        );
      }
      if (user) {
        await env.DB.prepare(
          `UPDATE OR IGNORE base_value_testers SET discord_id = ?
           WHERE id = ? AND discord_id IS NULL`,
        )
          .bind(user.discordId, tester.id)
          .run();
      }
    }
    if (!user && !tester) {
      return jsonResponse(
        {
          success: false,
          error: "Log in with Discord first. Reload the page to see how.",
        },
        401,
        undefined,
        origin,
      );
    }
    if (!tester) {
      const queue = await env.DB.prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(discord_id = ?), 0) AS mine
         FROM base_value_tests WHERE status = 'pending'`,
      )
        .bind(user?.discordId ?? null)
        .first<{ n: number; mine: number }>();
      const error =
        Number(queue?.mine ?? 0) >= BASE_VALUE_MAX_PENDING_EACH
          ? `You have ${BASE_VALUE_MAX_PENDING_EACH} tests waiting for review. Please wait until we have checked them.`
          : Number(queue?.n ?? 0) >= BASE_VALUE_MAX_PENDING
            ? "The review queue is full. Please try again later."
            : null;
      if (error)
        return jsonResponse({ success: false, error }, 503, undefined, origin);
    }
    const status = tester ? "approved" : "pending";
    // Never a name the sender typed, so nobody can borrow someone else's.
    const contributor = tester?.name ?? user?.username ?? null;

    const createdAt = new Date().toISOString();
    const test = {
      id: payload.testId,
      mode: payload.mode,
      createdAt,
      entries: payload.entries,
      fillers: payload.fillers,
      timer: payload.timer,
      ...(payload.gameVersion ? { gameVersion: payload.gameVersion } : {}),
      ...(payload.prediction && payload.entries.length === 1
        ? { prediction: payload.prediction }
        : {}),
      ...(payload.hideoutSkill !== undefined
        ? { hideoutSkill: payload.hideoutSkill }
        : {}),
      ...(payload.playedMode ? { playedMode: payload.playedMode } : {}),
      ...(payload.notes ? { notes: payload.notes } : {}),
    };
    const result = await env.DB.prepare(
      `INSERT INTO base_value_tests
         (id, mode, data_json, source, contributor, created_at,
          status, tester_id, discord_id)
       VALUES (?, ?, ?, 'contributor', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
    )
      .bind(
        payload.testId,
        payload.mode,
        JSON.stringify(test),
        contributor,
        createdAt,
        status,
        tester?.id ?? null,
        user?.discordId ?? null,
      )
      .run();
    if (!result.success) throw new Error("D1 insert was unsuccessful");
    return jsonResponse(
      {
        success: true,
        data: {
          ...test,
          source: "contributor",
          contributor: contributor ?? undefined,
          status,
        },
      },
      201,
      undefined,
      origin,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "base_value_test_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return jsonResponse(
      { success: false, error: "Could not save your test. Please try again." },
      500,
      undefined,
      origin,
    );
  }
}

async function loadPublicRecipeVotes(
  env: Env,
): Promise<Map<string, PublicRecipeVotes>> {
  // Workers expose caches.default; the root tsconfig's DOM types do not.
  const cache =
    typeof caches === "undefined"
      ? null
      : (caches as unknown as { default: Cache }).default;
  const cached = await cache?.match(PUBLIC_RECIPES_CACHE_KEY);
  let rows: RecipeStatsRow[];

  if (cached) {
    rows = await cached.json<RecipeStatsRow[]>();
  } else {
    const result = await env.DB.prepare(
      `SELECT ${RECIPE_STATS_COLUMNS}
       FROM recipe_feedback_stats`,
    ).all<RecipeStatsRow>();
    rows = result.results;
    await cache?.put(
      PUBLIC_RECIPES_CACHE_KEY,
      Response.json(rows, {
        headers: {
          "Cache-Control": `public, max-age=${PUBLIC_RECIPES_CACHE_SECONDS}`,
        },
      }),
    );
  }

  return new Map(
    rows.map((row) => {
      const stats = mapRecipeStats(row.recipe_id, row);
      return [
        row.recipe_id,
        {
          worked: stats.workedCount,
          didntWork: stats.didntWorkCount,
          lastWorkedAt: stats.lastWorkedAt,
          lastWorkedMode: stats.lastWorkedMode,
          lastDidntWorkAt: stats.lastDidntWorkAt,
          lastDidntWorkMode: stats.lastDidntWorkMode,
        },
      ] as const;
    }),
  );
}

/**
 * Public read-only recipe lookup for chat bots and other tools:
 * GET /api/recipes?q=<item>&format=text|json&limit=<n>
 * Without `q` it returns the whole catalog. JSON splits active recipes
 * (`recipes`) from ones that no longer work (`expired`).
 */
async function handlePublicRecipes(
  request: Request,
  env: Env,
): Promise<Response> {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET",
  };
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...corsHeaders, "Access-Control-Max-Age": "86400" },
    });
  }
  if (request.method !== "GET") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405, {
      ...corsHeaders,
      Allow: "GET, OPTIONS",
    });
  }

  const query = parsePublicRecipeQuery(new URL(request.url));
  const matches = searchRecipes(tarkovRecipes, query.q);
  let votes: Map<string, PublicRecipeVotes>;
  try {
    votes = await loadPublicRecipeVotes(env);
  } catch (error) {
    // Recipes are still useful without votes, so answer with what we have.
    console.error(
      JSON.stringify({
        event: "public_recipes_votes_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    votes = new Map();
  }

  const headers = {
    ...corsHeaders,
    "Cache-Control": `public, max-age=${PUBLIC_RECIPES_CACHE_SECONDS}`,
  };
  if (query.format === "text") {
    return new Response(formatRecipeText(matches, votes, query.q), {
      headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const publish = (list: Recipe[]) =>
    (query.limit === null ? list : list.slice(0, query.limit)).map((recipe) =>
      toPublicRecipe(recipe, votes.get(recipe.id)),
    );
  const active = matches.filter((recipe) => !recipe.expiredAt);
  const expired = matches.filter((recipe) => recipe.expiredAt);

  return jsonResponse(
    {
      success: true,
      total: active.length,
      expiredTotal: expired.length,
      recipes: publish(active),
      expired: publish(expired),
    },
    200,
    headers,
  );
}

/** Lists the public endpoints so bots and tools can discover them. */
function handlePublicEndpoints(request: Request): Response {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET",
  };
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...corsHeaders, "Access-Control-Max-Age": "86400" },
    });
  }
  if (request.method !== "GET") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405, {
      ...corsHeaders,
      Allow: "GET, OPTIONS",
    });
  }

  return jsonResponse(
    {
      success: true,
      baseUrl: new URL(request.url).origin,
      endpoints: PUBLIC_ENDPOINTS,
    },
    200,
    { ...corsHeaders, "Cache-Control": "public, max-age=3600" },
  );
}

export async function handleRequest(
  request: Request,
  env: Env,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === PUBLIC_ENDPOINTS_PATH) {
    return handlePublicEndpoints(request);
  }
  if (url.pathname === PUBLIC_RECIPES_PATH) {
    return handlePublicRecipes(request, env);
  }
  if (url.pathname === RECIPE_FEEDBACK_PATH) {
    return handleRecipeFeedback(request, env);
  }
  if (url.pathname === BASE_VALUE_LAB_PATH) {
    return handleBaseValueLab(request, env);
  }
  const authResponse = await handleLabAuth(request, env);
  if (authResponse) return authResponse;

  if (
    url.pathname !== FEEDBACK_PATH &&
    url.pathname !== RECIPE_SUBMISSIONS_PATH
  ) {
    return jsonResponse({ success: false, error: "Not found" }, 404);
  }

  const origin = getAllowedOrigin(request);
  if (request.method === "OPTIONS") {
    if (!origin) {
      return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
    }

    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      },
    });
  }

  if (request.method !== "POST") {
    return jsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      { Allow: "POST" },
      origin ?? undefined,
    );
  }

  if (!origin) {
    return jsonResponse({ success: false, error: "Origin not allowed" }, 403);
  }

  const rateLimit = await env.FEEDBACK_RATE_LIMITER.limit({
    key: getRateLimitKey(request, env),
  });
  if (!rateLimit.success) {
    return jsonResponse(
      { success: false, error: "Too many requests. Please try again shortly." },
      429,
      { "Retry-After": String(RATE_LIMIT_SECONDS) },
      origin,
    );
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    return jsonResponse(
      { success: false, error: "Invalid feedback payload." },
      400,
      undefined,
      origin,
    );
  }

  const body = await readBoundedBody(request);
  if (body === null) {
    return jsonResponse(
      { success: false, error: "Feedback payload is too large." },
      413,
      undefined,
      origin,
    );
  }

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(body);
  } catch {
    return jsonResponse(
      { success: false, error: "Invalid feedback payload." },
      400,
      undefined,
      origin,
    );
  }

  if (url.pathname === RECIPE_SUBMISSIONS_PATH) {
    const parsed = recipeSubmissionSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return jsonResponse(
        {
          success: false,
          error:
            "Select valid items, quantities, game mode and a special recipe timer.",
        },
        400,
        undefined,
        origin,
      );
    }

    const payload = parsed.data;
    try {
      const result = await env.DB.prepare(
        `INSERT INTO recipe_submissions
          (id, game_mode, timer_seconds, sacrifices_json, rewards_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
      )
        .bind(
          payload.submissionId,
          payload.gameMode,
          payload.timerSeconds,
          JSON.stringify(payload.sacrifices),
          JSON.stringify(payload.rewards),
          new Date().toISOString(),
        )
        .run();
      if (!result.success) throw new Error("D1 insert was unsuccessful");
      return jsonResponse(
        { success: true, id: payload.submissionId, status: "pending" },
        201,
        undefined,
        origin,
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "recipe_submission_failed",
          error: error instanceof Error ? error.message : "Unknown error",
        }),
      );
      return jsonResponse(
        {
          success: false,
          error: "Could not submit your recipe. Please try again.",
        },
        500,
        undefined,
        origin,
      );
    }
  }

  const payload = parseFeedbackPayload(rawPayload);
  if (!payload) {
    return jsonResponse(
      { success: false, error: "Invalid feedback payload." },
      400,
      undefined,
      origin,
    );
  }

  const createdAt = new Date().toISOString();

  try {
    const result = await env.DB.prepare(
      `INSERT INTO feedback (
        feedback_type,
        description,
        app_version,
        created_at
      ) VALUES (?, ?, ?, ?)`,
    )
      .bind(
        payload.type,
        payload.description,
        payload.version ?? null,
        createdAt,
      )
      .run();

    if (!result.success) {
      throw new Error("D1 insert was unsuccessful");
    }

    return jsonResponse(
      {
        success: true,
        data: [
          {
            id: result.meta.last_row_id,
            feedback_type: payload.type,
            description: payload.description,
            app_version: payload.version ?? null,
            created_at: createdAt,
          },
        ],
      },
      200,
      undefined,
      origin,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "feedback_insert_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );

    return jsonResponse(
      { success: false, error: "Failed to submit feedback" },
      500,
      undefined,
      origin,
    );
  }
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
import { tarkovRecipes, type Recipe } from "../../../data/recipes";
import {
  PUBLIC_ENDPOINTS,
  formatRecipeText,
  parsePublicRecipeQuery,
  searchRecipes,
  toPublicRecipe,
  type PublicRecipeVotes,
} from "./public-recipes";
import { RESTRICTED_RECIPE_MODE } from "../../../lib/recipe-mode-restriction";
