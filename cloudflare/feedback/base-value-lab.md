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
   `cloudflare/api` changed. Until the site is deployed, only testers with a
   code can send tests.
3. Check that `https://api.cultistcircle.com/auth/me` answers.
4. Deploy the site.

## Review

```powershell
bun run lab:review             # live queue
bun run lab:review -- --local  # local D1, to try it
```

Find the reference in Discord, check the same person posted it, compare the
screenshots, then approve or reject. Each test shows what approving it would do:
conflict, help settle a conflict, narrow the range or change nothing. Agreeing
with the results is not proof, and disagreeing is not a reason to reject. Tests
that match someone else's report are listed first.

Item values are checked against the local lab's cache. Run `bun run lab` once to
make or refresh it.

## Trusted testers

Press "Trust this person" on the review page. It says when someone has five
approved tests.

```powershell
bun run lab:testers -- list --remote
bun run lab:testers -- revoke "Name" --remote --hide-tests
bun run lab:testers -- link "Name" 123456789012345678 --remote
```

`revoke` sends that person's new tests back to review, and `--hide-tests` takes
every test linked to them out of the results.

Before Discord login, testers had private codes, and those still work. Sending
one test with the code while logged in moves the tester to their account. `link`
does the same from their Discord user ID. `add` still makes codes:

```powershell
bun run lab:testers -- add "Name" --remote
bun run lab:testers -- add "Name" --code "words-you-pick" --remote
bun run lab:testers -- add "Name" --claim "Old name" --remote
```

`add` prints the code once. Only its hash is stored, so send it privately and
make a new one if it is lost. `--claim` links tests from before codes existed, by
the name on them. Never write a real code or Discord ID in this repo.
