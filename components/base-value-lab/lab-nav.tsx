"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/base-value-lab", title: "Overview" },
  { href: "/base-value-lab/test", title: "Test" },
  { href: "/base-value-lab/results", title: "Results" },
  { href: "/base-value-lab/charts", title: "Charts" },
  { href: "/base-value-lab/research", title: "Research" },
] as const;

function LabNav() {
  // Trailing slashes are trimmed so "/base-value-lab/" still matches.
  const path = usePathname().replace(/\/+$/, "") || "/";
  return (
    <nav
      aria-label="Base Value Lab"
      className="flex h-full flex-1 justify-between text-[13px] sm:flex-none sm:justify-start sm:gap-1 sm:text-sm"
    >
      {PAGES.map((p) => {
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
      <div className="mx-auto flex h-12 w-full max-w-3xl items-center gap-5 px-4 lg:max-w-6xl">
        <h1 className="sr-only whitespace-nowrap text-sm font-medium text-gray-100 sm:not-sr-only">
          Base Value Lab
        </h1>
        <LabNav />
      </div>
    </header>
  );
}
