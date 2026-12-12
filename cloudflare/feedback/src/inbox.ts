// The owner's Feedback page: GET the feedback people sent and the recipes
// waiting for review. It only reads, and only answers the owner's account.

import { getAllowedOrigin, jsonResponse, type JsonRecord } from "./http";
import { getLabUser } from "./lab-auth";

// Under /auth/, so ../api already passes it on with the login cookie.
export const INBOX_PATH = "/auth/feedback";
const MAX_FEEDBACK = 1000;
const MAX_SUBMISSIONS = 300;

type Row = Record<string, string | number | null>;

function toSubmission(row: Row): JsonRecord[] {
  try {
    return [
      {
        id: row.id,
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

async function loadInbox(env: Env) {
  const [feedback, submissions, totals] = await env.DB.batch<Row>([
    env.DB.prepare(
      `SELECT id, feedback_type AS type, title, description,
              app_version AS version, created_at AS sentAt
       FROM feedback ORDER BY created_at DESC, id DESC LIMIT ?`,
    ).bind(MAX_FEEDBACK),
    env.DB.prepare(
      `SELECT id, game_mode, timer_seconds, sacrifices_json, rewards_json,
              created_at
       FROM recipe_submissions WHERE status = 'pending'
       ORDER BY created_at DESC LIMIT ?`,
    ).bind(MAX_SUBMISSIONS),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM feedback) AS feedback,
              (SELECT COUNT(*) FROM recipe_submissions
               WHERE status = ?) AS submissions`,
    ).bind("pending"),
  ]);
  return {
    feedback: feedback?.results ?? [],
    submissions: (submissions?.results ?? []).flatMap(toSubmission),
    totals: totals?.results[0] ?? { feedback: 0, submissions: 0 },
  };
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
  if (request.method !== "GET") return fail("Method not allowed", 405);
  // Browsers leave the Origin out of same-site reads.
  if (!origin && request.headers.has("origin"))
    return fail("Origin not allowed", 403);

  try {
    const user = await getLabUser(request, env);
    if (!user) return fail("Log in with Discord first.", 401);
    if (!user.isOwner) return fail("Only the site owner can see this.", 403);
    return jsonResponse(
      { success: true, data: await loadInbox(env) },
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
