// Served in place of /scan and /scan/demo when Stash Scan is turned off at
// build time: next.config.mjs adds the rewrite only then. The pages' own
// notFound() is prerendered as a 200, so this keeps a real 503 and noindex.
export function GET() {
  return new Response(DISABLED_SCAN_HTML, {
    status: 503,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

const DISABLED_SCAN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Stash Scan temporarily unavailable | Cultist Circle</title>
  <style>
    :root { color-scheme: dark; font-family: system-ui, sans-serif; }
    body { min-height: 100vh; margin: 0; display: grid; place-items: center; background: #09111b; color: #f1f5f9; }
    main { box-sizing: border-box; width: min(100%, 36rem); padding: 2rem; text-align: center; }
    h1 { margin: 0 0 1rem; font-size: clamp(1.75rem, 5vw, 2.5rem); line-height: 1.2; }
    p { margin: 0 auto 2rem; max-width: 30rem; color: #cbd5e1; line-height: 1.6; }
    a { display: inline-block; border-radius: .5rem; background: #22d3ee; color: #082f49; padding: .85rem 1.25rem; font-weight: 700; text-decoration: none; }
    a:hover { background: #67e8f9; }
    a:focus-visible { outline: 3px solid #f1f5f9; outline-offset: 4px; }
  </style>
</head>
<body><main>
  <h1>Stash Scan is temporarily unavailable</h1>
  <p>We’re working to bring it back. You can still plan your sacrifice with the calculator.</p>
  <a href="/">Go to calculator</a>
</main></body>
</html>`;
