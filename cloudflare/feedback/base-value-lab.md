# Base Value Lab tests

Anyone can send a test from `/base-value-lab/test` to `POST /api/base-value-lab`.

- With a trusted tester's code, the test is `approved` and counts at once. The
  name shown comes from the code, not from what the sender typed.
- Without a code, the test is `pending`. `GET /api/base-value-lab` never returns
  pending or rejected tests, so they can't affect the ranges, theories or charts.
- A wrong or revoked code is refused with 401. It is not saved as pending.

Requests share the feedback rate limit (5 a minute per IP), body size limit and
origin allowlist. Public tests stop at 1,000 waiting. All of this runs on the
Worker and D1; nothing here uses Vercel functions or stores images.

Public testers post two screenshots in #basevalue-lab on Discord with the `LAB-XXXXXXXX` reference
the page gives them. It is the first part of the test's id.

## Release order

The site must come last: the old Worker rejects the new fields.

1. Apply the migration. It marks every existing test as approved.
   `bunx wrangler d1 migrations apply cultist-circle-feedback --remote --config cloudflare/feedback/wrangler.jsonc`
2. `bun run feedback:deploy` straight after. Until then, tests sent through the
   old Worker are saved as pending.
3. Make codes for the trusted testers (below).
4. Deploy the site.

## Review

```powershell
bun run lab:review             # live queue
bun run lab:review -- --local  # local D1, to try it
```

Find the reference in Discord, compare the screenshots, then approve or reject.
Each test shows what approving it would do: conflict, help settle a conflict,
narrow the range or change nothing. Agreeing with the results is not proof, and
disagreeing is not a reason to reject. Tests that match someone else's report
are listed first.

Item values are checked against the local lab's cache. Run `bun run lab` once to
make or refresh it.

## Trusted testers

```powershell
bun run lab:testers -- list --remote
bun run lab:testers -- add "Name" --remote
bun run lab:testers -- add "Name" --from LAB-1A2B3C4D --remote
bun run lab:testers -- add "Name" --claim "Old name" --remote
bun run lab:testers -- add "Name" --code "words-you-pick" --remote
bun run lab:testers -- revoke "Name" --remote --hide-tests
```

`add` prints the code once. Only its hash is stored, so send it privately and
make a new one if it is lost. The tester enters it under "Your details" on the
Test page. `--from` links the tests that person sent before they had a code, and
`--claim` links tests from before codes existed, by the name on them. `--code`
sets a code you pick instead of a random one; give each tester a different one
and never write a real one in this repo. The review
page says when someone has five approved tests and gives the command.
`--hide-tests` takes every test linked to that tester out of the results.
