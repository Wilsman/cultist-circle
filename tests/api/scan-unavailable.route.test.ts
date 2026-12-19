import { describe, expect, test } from "vitest";
import { GET } from "@/app/scan-unavailable/route";

describe("scan-unavailable route", () => {
  test("serves the disabled Stash Scan page as an uncached, unindexed 503", async () => {
    const response = GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(await response.text()).toContain("Stash Scan is temporarily unavailable");
  });
});
