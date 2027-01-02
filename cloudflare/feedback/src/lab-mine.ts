// The lab's My tests page: GET every test an account sent, POST an edit or
// take one back. Nobody can reach a test that isn't their own.

import { baseValueTestSchema } from "../../../lib/base-value-submission";
import {
  getAllowedOrigin,
  jsonResponse,
  readBoundedBody,
  type JsonRecord,
} from "./http";
import { getLabUser } from "./lab-auth";

const MAX_TESTS = 500;

const editSchema = baseValueTestSchema.pick({
  entries: true,
  fillers: true,
  timer: true,
  notes: true,
  amuletLevel: true,
});

type Change = "ok" | "gone" | "unknown-item";

type MineRow = {
  id: string;
  data_json: string;
  status: string;
  created_at: string;
  edited_at: string | null;
  withdrawn_at: string | null;
};

/** Whether every tested item is (still) in the lab. */
export async function subjectsExist(
  env: Env,
  mode: string,
  entries: readonly { subjectId: string }[],
): Promise<boolean> {
  const ids = entries.map((e) => e.subjectId);
  const known = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM base_value_subjects
     WHERE mode = ? AND hidden = 0 AND id IN (${ids.map(() => "?").join(", ")})`,
  )
    .bind(mode, ...ids)
    .first<{ n: number }>();
  return Number(known?.n ?? 0) === ids.length;
}

async function loadMine(env: Env, discordId: string): Promise<JsonRecord[]> {
  // Tests the owner hid are left out: their sender can't change them.
  const { results } = await env.DB.prepare(
    `SELECT id, data_json, status, created_at, edited_at, withdrawn_at
     FROM base_value_tests
     WHERE discord_id = ? AND (hidden = 0 OR withdrawn_at IS NOT NULL)
     ORDER BY created_at DESC LIMIT ?`,
  )
    .bind(discordId, MAX_TESTS)
    .all<MineRow>();
  return results.flatMap((row) => {
    try {
      return [
        {
          id: row.id,
          test: JSON.parse(row.data_json) as JsonRecord,
          status: row.status,
          sentAt: row.created_at,
          editedAt: row.edited_at,
          withdrawn: row.withdrawn_at !== null,
        },
      ];
    } catch {
      return [];
    }
  });
}

async function withdraw(env: Env, discordId: string, id: string) {
  const result = await env.DB.prepare(
    `UPDATE base_value_tests SET hidden = 1, withdrawn_at = ?
     WHERE id = ? AND discord_id = ? AND hidden = 0`,
  )
    .bind(new Date().toISOString(), id, discordId)
    .run();
  return result.meta.changes > 0;
}

async function restore(
  env: Env,
  discordId: string,
  id: string,
  trusted: boolean,
) {
  // Approved only because its sender was trusted then, so it needs a review now.
  const result = await env.DB.prepare(
    `UPDATE base_value_tests
     SET hidden = 0, withdrawn_at = NULL,
         status = CASE
           WHEN status = 'approved' AND reviewed_at IS NULL AND ? = 0
           THEN 'pending' ELSE status END
     WHERE id = ? AND discord_id = ? AND withdrawn_at IS NOT NULL`,
  )
    .bind(trusted ? 1 : 0, id, discordId)
    .run();
  return result.meta.changes > 0;
}

/**
 * Replaces what went in, the timer and the notes. Only a trusted tester's
 * counted test goes on counting; every other one has to be reviewed (again),
 * or an approval would cover a test nobody checked.
 */
async function edit(
  env: Env,
  discordId: string,
  id: string,
  trusted: boolean,
  next: ReturnType<typeof editSchema.parse>,
): Promise<Change> {
  const row = await env.DB.prepare(
    `SELECT mode, data_json FROM base_value_tests
     WHERE id = ? AND discord_id = ? AND hidden = 0`,
  )
    .bind(id, discordId)
    .first<{ mode: string; data_json: string }>();
  if (!row) return "gone";
  if (!(await subjectsExist(env, row.mode, next.entries)))
    return "unknown-item";

  const { prediction, ...kept } = JSON.parse(row.data_json) as JsonRecord & {
    entries: { subjectId: string }[];
  };
  // Notes or an amulet someone cleared have to go, not stay from before.
  delete kept.notes;
  delete kept.amuletLevel;
  // The saved prediction was about one gun, so it goes when the gun changes.
  const sameGun =
    next.entries.length === 1 &&
    kept.entries.length === 1 &&
    next.entries[0].subjectId === kept.entries[0].subjectId;
  const test = {
    ...kept,
    entries: next.entries,
    fillers: next.fillers,
    timer: next.timer,
    ...(prediction && sameGun ? { prediction } : {}),
    ...(next.notes ? { notes: next.notes } : {}),
    ...(next.amuletLevel ? { amuletLevel: next.amuletLevel } : {}),
  };
  const result = await env.DB.prepare(
    `UPDATE base_value_tests
     SET original_json = COALESCE(original_json, data_json),
         data_json = ?, edited_at = ?, reviewed_by = NULL, reviewed_at = NULL,
         status = CASE WHEN status = 'approved' AND ? = 1
           THEN 'approved' ELSE 'pending' END
     WHERE id = ? AND discord_id = ? AND hidden = 0`,
  )
    .bind(
      JSON.stringify(test),
      new Date().toISOString(),
      trusted ? 1 : 0,
      id,
      discordId,
    )
    .run();
  return result.meta.changes > 0 ? "ok" : "gone";
}

export async function handleMyTests(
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
    const { discordId } = user;
    const trusted = user.tester !== null;

    if (isPost) {
      const contentType = request.headers.get("content-type")?.toLowerCase();
      if (!contentType?.startsWith("application/json"))
        return fail("Invalid request.", 400);
      let body: { id?: unknown; action?: unknown; test?: unknown } | null =
        null;
      try {
        body = JSON.parse((await readBoundedBody(request)) ?? "");
      } catch {
        // Refused below.
      }
      const id = body?.id;
      if (typeof id !== "string") return fail("Invalid request.", 400);

      let change: Change;
      if (body?.action === "withdraw")
        change = (await withdraw(env, discordId, id)) ? "ok" : "gone";
      else if (body?.action === "restore")
        change = (await restore(env, discordId, id, trusted)) ? "ok" : "gone";
      else if (body?.action === "edit") {
        const parsed = editSchema.safeParse(body.test);
        if (!parsed.success) return fail("Invalid test.", 400);
        const { success } = await env.FEEDBACK_RATE_LIMITER.limit({
          key: `bvl-edit:${discordId}`,
        });
        if (!success)
          return fail("Too many changes at once. Try again in a minute.", 429);
        change = await edit(env, discordId, id, trusted, parsed.data);
      } else return fail("Invalid request.", 400);

      if (change === "unknown-item")
        return fail("That item is no longer being tested.", 400);
      if (change === "gone")
        return fail("That test can't be changed any more.", 409);
    }

    return jsonResponse(
      { success: true, data: await loadMine(env, discordId) },
      200,
      undefined,
      origin ?? undefined,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "my_lab_tests_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return fail("Something went wrong. Please try again.", 500);
  }
}
