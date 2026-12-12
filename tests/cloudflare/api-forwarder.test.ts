import { afterEach, describe, expect, test, vi } from "vitest";
import api from "@/cloudflare/api/src/index";
import { getRateLimitKey } from "@/cloudflare/feedback/src/http";

const KEY = "shared-key";
const visit = (path: string, init: RequestInit = {}) =>
  api.fetch(new Request(`https://api.cultistcircle.com${path}`, init), {
    FORWARDER_KEY: KEY,
  });

afterEach(() => vi.unstubAllGlobals());

describe("api.cultistcircle.com", () => {
  test("passes a lab request on with the visitor's address", async () => {
    const upstream = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(null, {
          status: 302,
          headers: { Location: "https://discord.com", "Set-Cookie": "a=b" },
        }),
    );
    vi.stubGlobal("fetch", upstream);
    const response = await visit("/auth/discord/login?return=x", {
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        cookie: "c=d",
        "x-visitor-ip": "198.51.100.1",
      },
    });

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe(
      "https://cultist-circle-feedback.cultistcircle.workers.dev/auth/discord/login?return=x",
    );
    expect(init.redirect).toBe("manual");
    const headers = new Headers(init.headers);
    expect(headers.get("cookie")).toBe("c=d");
    expect(headers.get("x-visitor-ip")).toBe("203.0.113.7");
    expect(response.status).toBe(302);
    expect(response.headers.get("set-cookie")).toBe("a=b");
  });

  test("serves nothing but the lab", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await visit("/api/submit-feedback")).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe("rate limit key", () => {
  const request = (key: string) =>
    new Request("https://example.com", {
      headers: {
        "cf-connecting-ip": "192.0.2.1",
        "x-visitor-ip": "203.0.113.7",
        "x-forwarder-key": key,
      },
    });

  test("uses the visitor's address only from our forwarder", () => {
    expect(getRateLimitKey(request(KEY), { FORWARDER_KEY: KEY })).toBe(
      "203.0.113.7",
    );
    expect(getRateLimitKey(request("guess"), { FORWARDER_KEY: KEY })).toBe(
      "192.0.2.1",
    );
    // No key set: nothing can match it.
    expect(getRateLimitKey(request(""), {})).toBe("192.0.2.1");
  });
});
