"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount } from "@/hooks/use-account";

/** Page width shared by the lab bar and every lab page, so they line up. */
export const LAB_WIDTH =
  "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 2xl:max-w-[100rem]";

const PAGES = [
  { href: "/base-value-lab", title: "Start" },
  { href: "/base-value-lab/test", title: "Test" },
  { href: "/base-value-lab/results", title: "Results" },
  { href: "/base-value-lab/charts", title: "Charts" },
  { href: "/base-value-lab/research", title: "Research" },
] as const;
const REVIEW_PAGE = { href: "/base-value-lab/review", title: "Review" };

function LabNav() {
  // Trailing slashes are trimmed so "/base-value-lab/" still matches.
  const path = usePathname().replace(/\/+$/, "") || "/";
  const { user } = useAccount();
  const pages = user?.canReview ? [...PAGES, REVIEW_PAGE] : PAGES;
  return (
    <nav
      aria-label="Base Value Lab"
      className="flex h-full flex-1 justify-between text-[13px] sm:flex-none sm:justify-start sm:gap-1 sm:text-sm"
    >
      {pages.map((p) => {
        const current = path === p.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={current ? "page" : undefined}
            className={`flex h-full items-center whitespace-nowrap border-b-2 px-1 sm:px-3 ${
              current
                ? "border-amber-400 font-medium text-gray-100"
                : "border-transparent text-gray-400 hover:text-gray-100"
            }`}
          >
            {p.title}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The bar with the title and page links on every lab page. It sticks below
 * the site nav (57px), which only stays put from sm up. 49px tall itself;
 * the sticky offsets on the Charts page count on that.
 */
export function LabHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-gray-800 bg-[#101720]/95 backdrop-blur sm:top-[57px]">
      <div className={`${LAB_WIDTH} flex h-12 items-center gap-5`}>
        <h1 className="sr-only whitespace-nowrap text-sm font-medium text-gray-100 sm:not-sr-only">
          Base Value Lab
        </h1>
        <LabNav />
      </div>
    </header>
  );
}
