// api.cultistcircle.com. The domain is in a different Cloudflare account from
// the feedback Worker, so this passes the lab's requests on to it.

const UPSTREAM = "https://cultist-circle-feedback.cultistcircle.workers.dev";

interface ApiEnv {
  /** Shared with the feedback Worker, which then trusts the visitor's IP. */
  FORWARDER_KEY: string;
}

export function isLabPath(pathname: string) {
  return pathname === "/api/base-value-lab" || pathname.startsWith("/auth/");
}

const api = {
  async fetch(request: Request, env: ApiEnv): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    if (!isLabPath(pathname)) {
      return Response.json(
        { success: false, error: "Not found" },
        { status: 404 },
      );
    }
    const headers = new Headers(request.headers);
    headers.set("X-Forwarder-Key", env.FORWARDER_KEY);
    headers.set("X-Visitor-IP", request.headers.get("cf-connecting-ip") ?? "");
    return fetch(UPSTREAM + pathname + search, {
      method: request.method,
      headers,
      body: request.body,
      // The browser has to follow the login's redirects, not this Worker.
      redirect: "manual",
    });
  },
};

export default api;
