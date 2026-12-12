// The lab's Review page: GET the tests waiting for review, POST a decision.
// Only testers with can_review set may use it, and never on their own tests.

import {
  getAllowedOrigin,
  jsonResponse,
  readBoundedBody,
  type JsonRecord,
} from "./http";
import { getLabUser } from "./lab-auth";

const MAX_WAITING = 200;
const MAX_DECIDED = 20;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type ReviewRow = {
  id: string;
  data_json: string;
  status: string;
  created_at: string;
  username: string | null;
  display_name: string | null;
  own: number;
  approved_before: number | null;
  rejected_before: number | null;
  reviewed_at: string | null;
  edited_at: string | null;
  reviewer: string | null;
};

// Discord IDs stay here. The page only needs names.
const SELECT_TESTS = `
  SELECT t.id, t.data_json, t.status, t.created_at, t.reviewed_at,
         t.edited_at,
         COALESCE(u.username, t.contributor) AS username, u.display_name,
         t.discord_id IS ?1 AS own,
         c.approved AS approved_before, c.rejected AS rejected_before,
         COALESCE(r.display_name, r.username) AS reviewer
  FROM base_value_tests t
  LEFT JOIN lab_users u ON u.discord_id = t.discord_id
  LEFT JOIN lab_users r ON r.discord_id = t.reviewed_by
  LEFT JOIN (
    SELECT discord_id, SUM(status = 'approved') AS approved,
           SUM(status = 'rejected') AS rejected
    FROM base_value_tests
    WHERE hidden = 0 AND discord_id IS NOT NULL
    GROUP BY discord_id
  ) c ON c.discord_id = t.discord_id
  WHERE t.hidden = 0`;

function toReview(row: ReviewRow): JsonRecord[] {
  try {
    return [
      {
        id: row.id,
        test: JSON.parse(row.data_json) as JsonRecord,
        status: row.status,
        sentAt: row.created_at,
        username: row.username,
        displayName: row.display_name,
        own: row.own === 1,
        approvedBefore: row.approved_before ?? 0,
        rejectedBefore: row.rejected_before ?? 0,
        reviewedAt: row.reviewed_at,
        editedAt: row.edited_at,
        reviewer: row.reviewer,
      },
    ];
  } catch {
    return [];
  }
}

async function loadReviews(env: Env, discordId: string) {
  const [waiting, decided] = await env.DB.batch<ReviewRow>([
    env.DB.prepare(
      `${SELECT_TESTS} AND t.status = 'pending'
       ORDER BY t.created_at LIMIT ?2`,
    ).bind(discordId, MAX_WAITING),
    env.DB.prepare(
      `${SELECT_TESTS} AND t.status != 'pending' AND t.reviewed_at IS NOT NULL
       ORDER BY t.reviewed_at DESC LIMIT ?2`,
    ).bind(discordId, MAX_DECIDED),
  ]);
  return {
    waiting: (waiting?.results ?? []).flatMap(toReview),
    decided: (decided?.results ?? []).flatMap(toReview),
  };
}

/**
 * Saves a decision. False when the test can't take it (any more), or when its
 * sender has changed it since the reviewer loaded it (`editedAt`).
 */
async function decide(
  env: Env,
  discordId: string,
  action: "approve" | "reject" | "undo",
  id: string,
  editedAt: string | null,
): Promise<boolean> {
  const statement =
    action === "undo"
      ? env.DB.prepare(
          `UPDATE base_value_tests
           SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL
           WHERE id = ?1 AND hidden = 0 AND status != 'pending'
             AND reviewed_at IS NOT NULL AND discord_id IS NOT ?2`,
        ).bind(id, discordId)
      : env.DB.prepare(
          `UPDATE base_value_tests
           SET status = ?3, reviewed_by = ?2, reviewed_at = ?4
           WHERE id = ?1 AND hidden = 0 AND status = 'pending'
             AND discord_id IS NOT ?2 AND edited_at IS ?5`,
        ).bind(
          id,
          discordId,
          action === "approve" ? "approved" : "rejected",
          new Date().toISOString(),
          editedAt,
        );
  const result = await statement.run();
  return result.meta.changes > 0;
}

export async function handleLabReview(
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
  const isPost = request.method === "POST";
  if (!isPost && request.method !== "GET")
    return fail("Method not allowed", 405);
  // Browsers leave the Origin out of same-site reads, but never of a POST.
  if (!origin && (isPost || request.headers.has("origin")))
    return fail("Origin not allowed", 403);

  try {
    const user = await getLabUser(request, env);
    if (!user) return fail("Log in with Discord first.", 401);
    if (!user.canReview) return fail("Only reviewers can do this.", 403);

    if (isPost) {
      const contentType = request.headers.get("content-type")?.toLowerCase();
      if (!contentType?.startsWith("application/json"))
        return fail("Invalid request.", 400);
      let body: {
        id?: unknown;
        action?: unknown;
        editedAt?: unknown;
      } | null = null;
      try {
        body = JSON.parse((await readBoundedBody(request)) ?? "");
      } catch {
        // Refused below.
      }
      const id = body?.id;
      const action = body?.action;
      if (
        typeof id !== "string" ||
        !UUID.test(id) ||
        (action !== "approve" && action !== "reject" && action !== "undo")
      )
        return fail("Invalid request.", 400);
      const editedAt =
        typeof body?.editedAt === "string" ? body.editedAt : null;
      if (!(await decide(env, user.discordId, action, id, editedAt)))
        return fail("That test was just changed or already reviewed.", 409);
    }

    return jsonResponse(
      { success: true, data: await loadReviews(env, user.discordId) },
      200,
      undefined,
      origin ?? undefined,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "lab_review_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return fail("Something went wrong. Please try again.", 500);
  }
}
