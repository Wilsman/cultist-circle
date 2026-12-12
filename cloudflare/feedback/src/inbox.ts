// The owner's Feedback page: GET the feedback and recipes people sent, POST a
// decision on a recipe. It only answers the owner's account.

import {
  getAllowedOrigin,
  jsonResponse,
  readBoundedBody,
  type JsonRecord,
} from "./http";
import { getLabUser } from "./lab-auth";

// Under /auth/, so ../api already passes it on with the login cookie.
export const INBOX_PATH = "/auth/feedback";
const MAX_FEEDBACK = 1000;
const MAX_WAITING = 300;
const MAX_DECIDED = 100;

type Row = Record<string, string | number | null>;

function toSubmission(row: Row): JsonRecord[] {
  try {
    return [
      {
        id: row.id,
        status: row.status,
        gameMode: row.game_mode,
        timerSeconds: row.timer_seconds,
        sacrifices: JSON.parse(String(row.sacrifices_json)) as unknown,
        rewards: JSON.parse(String(row.rewards_json)) as unknown,
        sentAt: row.created_at,
      },
    ];
  } catch {
    return [];
  }
}

const SELECT_SUBMISSIONS = `
  SELECT id, status, game_mode, timer_seconds, sacrifices_json, rewards_json,
         created_at
  FROM recipe_submissions`;

async function loadInbox(env: Env) {
  const [feedback, waiting, decided, totals] = await env.DB.batch<Row>([
    env.DB.prepare(
      `SELECT id, feedback_type AS type, title, description,
              app_version AS version, created_at AS sentAt
       FROM feedback ORDER BY created_at DESC, id DESC LIMIT ?`,
    ).bind(MAX_FEEDBACK),
    env.DB.prepare(
      `${SELECT_SUBMISSIONS} WHERE status = 'pending'
       ORDER BY created_at DESC LIMIT ?`,
    ).bind(MAX_WAITING),
    env.DB.prepare(
      `${SELECT_SUBMISSIONS} WHERE status != 'pending'
       ORDER BY created_at DESC LIMIT ?`,
    ).bind(MAX_DECIDED),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM feedback) AS feedback,
              (SELECT COUNT(*) FROM recipe_submissions
               WHERE status = ?) AS submissions`,
    ).bind("pending"),
  ]);
  return {
    feedback: feedback?.results ?? [],
    submissions: [
      ...(waiting?.results ?? []),
      ...(decided?.results ?? []),
    ].flatMap(toSubmission),
    totals: totals?.results[0] ?? { feedback: 0, submissions: 0 },
  };
}

const DECISIONS = {
  approve: "approved",
  reject: "rejected",
  undo: "pending",
} as const;

/** The decision in a POST, or null when it isn't a valid one. */
async function readDecision(request: Request) {
  const type = request.headers.get("content-type")?.toLowerCase();
  if (!type?.startsWith("application/json")) return null;
  try {
    const body = JSON.parse((await readBoundedBody(request)) ?? "") as {
      id?: unknown;
      action?: unknown;
    } | null;
    if (typeof body?.id !== "string" || typeof body.action !== "string")
      return null;
    if (!Object.hasOwn(DECISIONS, body.action)) return null;
    return {
      id: body.id,
      status: DECISIONS[body.action as keyof typeof DECISIONS],
    };
  } catch {
    return null;
  }
}

/**
 * Saves a decision. False when another tab already made it. Approving only
 * marks the recipe: the site's recipes live in data/recipes.ts.
 */
async function decide(
  env: Env,
  { id, status }: { id: string; status: string },
) {
  const result = await env.DB.prepare(
    `UPDATE recipe_submissions SET status = ?
     WHERE id = ? AND (status = 'pending') != (? = 'pending')`,
  )
    .bind(status, id, status)
    .run();
  return result.meta.changes > 0;
}

export async function handleInbox(
  request: Request,
  env: Env,
): Promise<Response> {
  const origin = getAllowedOrigin(request);
  const fail = (error: string, status: number) =>
    jsonResponse(
      { success: false, error },
      status,
      undefined,
      origin ?? undefined,
    );
  const { method } = request;
  if (method !== "GET" && method !== "POST" && method !== "OPTIONS")
    return fail("Method not allowed", 405);
  // Browsers leave the Origin out of same-site reads, but never of a POST.
  if (!origin && (method !== "GET" || request.headers.has("origin")))
    return fail("Origin not allowed", 403);
  // The site is on another host, so browsers ask before they send JSON.
  if (method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin!,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      },
    });

  try {
    const user = await getLabUser(request, env);
    if (!user) return fail("Log in with Discord first.", 401);
    if (!user.isOwner) return fail("Only the site owner can see this.", 403);
    let data: JsonRecord;
    if (method === "POST") {
      const decision = await readDecision(request);
      if (!decision) return fail("Invalid request.", 400);
      if (!(await decide(env, decision)))
        return fail("That recipe was already changed somewhere else.", 409);
      data = decision;
    } else {
      data = await loadInbox(env);
    }
    return jsonResponse(
      { success: true, data },
      200,
      undefined,
      origin ?? undefined,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "inbox_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return fail("Something went wrong. Please try again.", 500);
  }
}
