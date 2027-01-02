# Base Value Lab tests

Anyone can look at the lab. To send a test to `POST /api/base-value-lab`, people
log in with Discord.

- A trusted tester's test is `approved` and counts at once.
- Everyone else's is `pending`. `GET /api/base-value-lab` never returns pending
  or rejected tests, so they can't affect the ranges, theories or charts.
- The name shown comes from the login, never from what the sender typed.

Requests share the feedback rate limit (5 a minute per IP), body size limit and
origin allowlist. Up to 20 tests can wait per person and 1,000 in total. All of
this runs on the Worker and D1; nothing here uses Vercel functions or stores
images.

Public testers post two screenshots in #basevalue-lab on Discord with the
`LAB-XXXXXXXX` reference the page gives them. It is the first part of the test's
id.

## Sacred Amulet

Tests should be run without one. If someone used one anyway, they say so with the
calculator's bonus dropdown. The test is saved with `amuletLevel` (their Hideout
Management level) but never counts, because the timer ranges assume no bonus.

## Guns the lab doesn't have

Trusted testers can add one from "I did a different test" on the Test page. They
pick a gun as a trader sells it, then take parts off or add them. It is saved
with its first test as a row in `base_value_subjects`, and everyone sees it. The
Worker refuses this from anyone else, because nobody reviews the gun itself.

## My tests

`/base-value-lab/my-tests` shows people everything they sent, through `GET` and
`POST /api/base-value-lab?view=mine`. The Worker matches the login's Discord ID,
so nobody can see or change another person's tests.

- Undo hides a test (`hidden` and `withdrawn_at`). Put back undoes that. A test
  the owner hid has no `withdrawn_at`, so its sender can't bring it back.
- An edited test waits for review, unless a trusted tester edits one of their
  counted tests. The first version stays in `original_json`.
- A review decision fails when the sender edited the test after the reviewer
  loaded it.
- An undone test still counts towards the limit of 20 for a day.

## Discord login

It uses the CultistBot application, with the `identify` scope only. The Worker
keeps the Discord ID, username, display name and picture, and throws Discord's
token away. The browser gets a random 90-day cookie and the database keeps its hash.

The account menu in the site nav remembers the login in the browser. It asks the
Worker who is logged in once per page load, but only for people who logged in
before. Everyone else makes no request, except on the Test page.

- The cookie needs a cultistcircle.com address, so the lab talks to
  `api.cultistcircle.com`. Everything else still uses the workers.dev address.
- The domain is in a different Cloudflare account, so a small Worker there
  (`cloudflare/api`) passes the lab's requests on to this one. Deploy it with
  `bun run api:deploy`, after `bunx wrangler auth create cultistcircle` once with
  that account's login. Both Workers share a random `FORWARDER_KEY` secret, so
  the rate limit still counts each visitor.
- These redirects must be set under OAuth2 on the Discord application:
  `https://api.cultistcircle.com/auth/discord/callback` and
  `http://localhost:3000/auth/discord/callback`.
- Discord accepts PKCE without the application's secret. If that changes, run
  `bunx wrangler secret put DISCORD_CLIENT_SECRET --config cloudflare/feedback/wrangler.jsonc`.
- Locally, open the site on `http://localhost:3000`, not `127.0.0.1`. Cookies
  differ between the two.

To delete someone's data, remove their rows from `lab_sessions` and `lab_users`,
and clear `discord_id` and `contributor` on their rows in `base_value_tests`.

## Release order

The site must come last: it needs the new address and login.

1. `bunx wrangler d1 migrations apply cultist-circle-feedback --remote --config cloudflare/feedback/wrangler.jsonc`
2. `bun run feedback:deploy` straight after, and `bun run api:deploy` if
   `cloudflare/api` changed.
3. Check that `https://api.cultistcircle.com/auth/me` answers.
4. Deploy the site.

## Review

Reviewers use `/base-value-lab/review`. Its link only shows for them, and the
Worker checks every request (`GET` and `POST /api/base-value-lab?view=review`).

- Only a trusted tester with `can_review` set can review.
- Nobody can decide or undo their own test.
- Each decision keeps who made it and when. Any reviewer can undo it, which puts
  the test back in the queue.

The owner can also review on this PC. Only this one can trust someone or reject
everything they sent:

```powershell
bun run lab:review             # live queue
bun run lab:review -- --local  # local D1, to try it
```

Find the reference in Discord, check the same person posted it, compare the
screenshots, then approve or reject. Each test shows what approving it would do:
conflict, help settle a conflict, narrow the range or change nothing. Agreeing
with the results is not proof, and disagreeing is not a reason to reject. Tests
that match someone else's report are listed first.

Both check the item values that came with a test. The site uses current item
data. The local one uses the local lab's cache: run `bun run lab` once to make or
refresh it.

## Gun minimums in the calculator

The calculator uses a gun's safe minimum instead of its listed value. This covers
default guns and presets traders sell, not custom builds.
A minimum needs two different people who each prove it and no counted test that
says otherwise. A gun on the Hot Sacrifices list by itself only needs one. It never uses a predicted value. The sum is in
`lib/base-value-minimum.ts`, and the Results page shows every gun's status.

New tests don't change the calculator by themselves. To publish them:

```powershell
bun run lab:minimums   # rewrites config/gun-minimums.json from the live lab
```

Check the diff, then commit and deploy. If a gun's listed value changes in a
patch, the site ignores its old minimum until it is tested and published again.

Auto Select skips weapons by default, but it can pick a gun with a published
minimum when it uses trader prices. It still skips them at flea prices: a minimum only
holds for the gun exactly as sold, and flea listings can be worn or missing
parts. The rule is in `applyItemFilters` in `lib/calculator-settings.ts`.

The setups on the Test page are in `lib/base-value-wanted.ts`. A new gun also
needs a row in `base_value_subjects`, added with `bun run lab:push`.

## Trusted testers

Press "Trust this person" in `bun run lab:review`. It says when someone has five
approved tests.

```powershell
bun run lab:testers -- list --remote
bun run lab:testers -- add "Name" their.discord.name --remote
bun run lab:testers -- revoke "Name" --remote --hide-tests
bun run lab:testers -- reviewer "Name" --remote
bun run lab:testers -- reviewer "Name" --remote --off
```

`add` trusts a Discord account. Their Discord name works once they have logged in,
their user ID always does. It also brings back someone you revoked, and links the
tests they sent before Discord login to their account.

`reviewer` lets a trusted tester review other people's tests, and `--off` stops
that.

`revoke` sends that person's new tests back to review, and `--hide-tests` takes
every test linked to them out of the results.

Testers had private codes before Discord login. Those no longer work, and the
`code_hash` column is unused. Never write a real Discord ID in this repo.

## Findings

What the tests have taught us goes in the dated research log on
`/base-value-lab/research` (`components/base-value-lab/research.tsx`), newest
first. Update the open questions there when a test answers one. This file is only
for how the lab works.
