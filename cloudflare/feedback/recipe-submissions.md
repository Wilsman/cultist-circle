# Special recipe submissions

The Recipes page submits directly to `POST /api/recipe-submissions` on the existing
feedback Worker (through the local rewrite during development). No account or
contact details are required. Requests share the feedback IP rate limit, body
size limit and origin allowlist. The server validates item IDs, names, quantities,
game mode and timer. Item names are untrusted reports, not verified catalog data.

All records enter `recipe_submissions` with `status = 'pending'`. There is no public
read endpoint. Repeating a request with the same submission ID is a no-op, so a
retry after a lost response does not create another record.

## Setup

Apply migration 0007 before running the updated Worker. For local testing:

```powershell
bunx wrangler d1 migrations apply cultist-circle-feedback --local --config cloudflare/feedback/wrangler.jsonc
bun run dev
```

For deployment, apply the migrations with `--remote`, deploy the Worker using
`bun run feedback:deploy`, then deploy the frontend through the existing workflow.

## Reading it on the site

The owner's account menu links to `/feedback`: the messages people sent, the
recipes they sent and the recipe votes. Approve, Reject and Undo change a
recipe's `status` and nothing else, so an approved recipe still has to be added to
`data/recipes.ts`. The Worker answers `GET` and `POST /auth/feedback` for one
Discord account, set by ID outside this public repo:

```powershell
bunx wrangler secret put OWNER_DISCORD_ID --config cloudflare/feedback/wrangler.jsonc
```

Without it, nobody can open the page. To try it locally, add
`--var OWNER_DISCORD_ID:<your ID>` to the `feedback:dev` command.

## Review

Use the standalone local review page in `tools/recipe-review/` (plain HTML/JS/CSS,
no app dependency). It fetches through your own wrangler login, so no extra
Cloudflare auth is needed:

```powershell
bun run review:fetch
bun run review --serve
```

Open the printed URL (default `http://127.0.0.1:3210/`). The page loads the
fetched `submissions.json` (gitignored), or a file/pasted wrangler JSON, and each
card offers Copy approve SQL, Copy reject SQL, Copy add-recipe names and local
Mark approve/reject tracking. `bun run review:fetch -- --local` reads local D1
state instead of remote; `-- --limit 20` fetches fewer rows. `sample.json` lets
you try the UI without touching D1.

`bun run feedback:dashboard` serves the same review page as the Submissions tab of
a wider local dashboard (`tools/feedback-dashboard/`), next to an Inbox for the
`feedback` table and a Recipe votes table built from `recipe_feedback_stats`. It
is read-only, writes its fetched rows to the gitignored `data.json`, never fetches
raw per-client votes, and accepts the same `--local`, `--limit` and `--port` flags.
`bun run feedback:dashboard:fetch` refreshes the data without serving.

Alternatively, use the Cloudflare D1 console for `cultist-circle-feedback` directly:

```sql
SELECT id, game_mode, timer_seconds, sacrifices_json, rewards_json, created_at
FROM recipe_submissions
WHERE status = 'pending'
ORDER BY created_at ASC
LIMIT 100;
```

Verify the reported items and timer, then add accepted recipes through the existing
`bun run add-recipe` workflow in `data/recipes.ts`. Check mode applicability during
review: the submitted mode is an observation, not proof of a mode restriction.
Publish through the normal app deployment. Mark the row on the Feedback page, or
with its exact ID:

```sql
UPDATE recipe_submissions SET status = 'approved' WHERE id = '<reviewed submission ID>' AND status = 'pending';
```

Changing the status alone does not publish a recipe. Public recipes continue to
use the curated catalog, stable IDs, completion tracking and existing vote system.
