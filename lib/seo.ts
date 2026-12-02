import type { Metadata } from "next";

export const SITE_URL = "https://cultistcircle.com";
export const SITE_NAME = "Cultist Circle";

// Search titles and descriptions. Keep claims to what the FAQ states:
// 350,001+ gives a 14h ritual, 400,000+ a 25% chance of the 6h one.
export const HOME_SEO = {
  title: "Cultist Circle Calculator for Escape from Tarkov",
  description:
    "Find the cheapest items to sacrifice in the Tarkov Cultist Circle. Hit 400,000 base value for a chance at a 6h ritual, or 350,001 for 14h.",
  path: "/",
  absoluteTitle: true,
} satisfies PageSeo;

export const RECIPES_SEO = {
  title: "Cultist Circle Recipes",
  description:
    "Every known Escape from Tarkov Cultist Circle recipe: the exact items to sacrifice, the timer and the reward you get back.",
  path: "/recipes",
} satisfies PageSeo;

export const BASE_VALUES_SEO = {
  title: "Tarkov Item Base Values",
  description:
    "Search the base value of every Escape from Tarkov item, the number the Cultist Circle adds up, next to its flea and trader prices.",
  path: "/base-values",
} satisfies PageSeo;

export const FAQ_SEO = {
  title: "Cultist Circle Guide and FAQ",
  description:
    "How the Escape from Tarkov Cultist Circle works: base value thresholds, ritual timers, recipes, items you can't sacrifice and tips for 6h rituals.",
  path: "/faq",
} satisfies PageSeo;

export const TRACKER_SEO = {
  title: "Ritual Tracker",
  description:
    "Track Cultist Circle countdowns, returned rewards, costs, and personal ritual performance locally in your browser.",
  path: "/tracker",
} satisfies PageSeo;

export const SCAN_SEO = {
  title: "Stash Scan",
  description:
    "Upload Escape from Tarkov stash or scav case screenshots and find the cheapest items to reach a Cultist Circle threshold.",
  path: "/scan",
} satisfies PageSeo;

export const UPDATES_SEO = {
  title: "Changelog",
  description: "Every change to Cultist Circle, newest first.",
  path: "/updates",
} satisfies PageSeo;

export const PRIVACY_SEO = {
  title: "Privacy Policy",
  description:
    "What Cultist Circle stores, which cookies and analytics it uses, and how to opt out.",
  path: "/privacy-policy",
} satisfies PageSeo;

type PageSeo = {
  /** Page title; the root layout adds " | Cultist Circle" unless absolute. */
  title: string;
  description: string;
  /** Path of this page, used for its canonical link and og:url. */
  path: string;
  /** Use the title as-is, without the site name suffix. */
  absoluteTitle?: boolean;
};

/**
 * Full metadata for one page: title, description, self-canonical and share
 * text. Without it a page shows the home title and description and looks
 * like a duplicate of the home page. Every indexable page should call this.
 * Setting openGraph here stops the root opengraph-image from cascading, so
 * every page that uses this needs its own opengraph-image.tsx.
 */
export function pageMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
}: PageSeo): Metadata {
  const fullTitle = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      url: path,
    },
    twitter: {
      card: "summary_large_image",
      site: "@wilsman77",
      creator: "@wilsman77",
      title: fullTitle,
      description,
    },
  };
}
