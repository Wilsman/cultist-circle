import type { MetadataRoute } from "next";
import { ENABLE_STASH_SCAN } from "@/config/feature-flags";
import { SITE_URL } from "@/lib/seo";

// Indexable pages only. base-value-lab, scan/demo and 404 are noindex.
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "/",
    "/recipes",
    "/base-values",
    "/tracker",
    ...(ENABLE_STASH_SCAN ? ["/scan"] : []),
    "/faq",
    "/updates",
    "/privacy-policy",
  ];
  return paths.map((path) => ({ url: `${SITE_URL}${path}` }));
}
