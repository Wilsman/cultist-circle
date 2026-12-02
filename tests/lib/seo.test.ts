import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import * as seo from "@/lib/seo";

const pages = Object.entries(seo)
  .filter(([name]) => name.endsWith("_SEO"))
  .map(([, page]) => page as { title: string; description: string; path: string });

describe("page SEO", () => {
  it("gives every sitemap page its own metadata", () => {
    const paths = new Set(pages.map((page) => page.path));
    for (const { url } of sitemap()) {
      expect(url.startsWith(seo.SITE_URL)).toBe(true);
      expect(paths).toContain(url.slice(seo.SITE_URL.length));
    }
  });

  it("keeps titles and descriptions unique and short enough for Google", () => {
    expect(new Set(pages.map((page) => page.title)).size).toBe(pages.length);
    expect(new Set(pages.map((page) => page.description)).size).toBe(pages.length);
    for (const page of pages) {
      expect(page.description.length).toBeLessThanOrEqual(160);
    }
  });

  it("points each page's canonical and og:url at itself", () => {
    for (const page of pages) {
      const metadata = seo.pageMetadata(page);
      expect(metadata.alternates?.canonical).toBe(page.path);
      expect(metadata.openGraph?.url).toBe(page.path);
    }
  });
});
