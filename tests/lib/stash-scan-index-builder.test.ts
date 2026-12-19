// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildIndex, canReuseIndex, type CatalogEntry } from "@/lib/stash-scan/index-builder";
import type { IndexMetadata } from "@/lib/stash-scan/index-file";

const entry = (id: string): CatalogEntry => ({
  id,
  shortName: id,
  width: 1,
  height: 1,
  gridImageLink: `https://assets.example/${id}-grid-image.webp`,
});

describe("buildIndex", () => {
  let imageDir: string;

  beforeEach(async () => {
    imageDir = await mkdtemp(path.join(os.tmpdir(), "stash-scan-grid-"));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(imageDir, { recursive: true, force: true });
  });

  const stubStatuses = (statuses: Record<string, number>) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const id = Object.keys(statuses).find((key) => url.endsWith(`/${key}-grid-image.webp`));
        return new Response(null, { status: id ? statuses[id] : 500, statusText: "stub" });
      }),
    );
  };

  it("leaves out items whose grid image is not on Tarkov.dev yet without making the index incomplete", async () => {
    stubStatuses({ a: 404, b: 404 });
    const { metadata } = await buildIndex([entry("a"), entry("b")], imageDir, () => {});

    expect(metadata.complete).toBe(true);
    expect(metadata.missing).toBe(2);
  });

  it("still marks the index incomplete when a download fails for another reason", async () => {
    stubStatuses({ a: 404, b: 503 });
    const { metadata } = await buildIndex([entry("a"), entry("b")], imageDir, () => {});

    expect(metadata.complete).toBe(false);
    expect(metadata.missing).toBe(1);
  });
});

describe("canReuseIndex", () => {
  const builtAt = "2026-12-19T12:00:00.000Z";
  const now = Date.parse(builtAt);
  const metadata = (overrides: Partial<IndexMetadata> = {}): IndexMetadata => ({
    featureVersion: 1,
    catalogHash: "abc",
    builtAt,
    items: 10,
    complete: true,
    ...overrides,
  });
  const hours = (n: number) => n * 60 * 60 * 1000;

  it("reuses a complete index of the same catalog", () => {
    expect(canReuseIndex(metadata(), "abc", now + hours(1000))).toBe(true);
  });

  it("rebuilds for a different catalog, an incomplete index or no index", () => {
    expect(canReuseIndex(metadata(), "def", now)).toBe(false);
    expect(canReuseIndex(metadata({ complete: false }), "abc", now)).toBe(false);
    expect(canReuseIndex(undefined, "abc", now)).toBe(false);
  });

  it("retries items missing upstream once a day", () => {
    const withMissing = metadata({ missing: 3 });
    expect(canReuseIndex(withMissing, "abc", now + hours(23))).toBe(true);
    expect(canReuseIndex(withMissing, "abc", now + hours(25))).toBe(false);
  });
});
