"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LabScale } from "@/components/base-value-lab/lab-scale";
import { useAccount } from "@/hooks/use-account";

/** Page width shared by every lab page. */
export const LAB_WIDTH =
  "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 2xl:max-w-[100rem]";

const HOME = "/base-value-lab";
const PAGES = [
  { href: "/base-value-lab/test", title: "Test" },
  { href: "/base-value-lab/results", title: "Results" },
  { href: "/base-value-lab/charts", title: "Charts" },
  { href: "/base-value-lab/research", title: "Research" },
] as const;
const MY_TESTS_PAGE = { href: "/base-value-lab/my-tests", title: "My tests" };
const REVIEW_PAGE = { href: "/base-value-lab/review", title: "Review" };

function LabNav() {
  // Trailing slashes are trimmed so "/base-value-lab/" still matches.
  const path = usePathname().replace(/\/+$/, "") || "/";
  const { user } = useAccount();
  // Only for people who are logged in, so they sit apart on the right.
  const ownPages = [
    ...(user ? [MY_TESTS_PAGE] : []),
    ...(user?.canReview ? [REVIEW_PAGE] : []),
  ];
  // The links don't all fit on a phone, so bring the open page's into view.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (nav.current && link)
      nav.current.scrollLeft =
        link.offsetLeft - nav.current.offsetLeft - nav.current.clientWidth / 2;
  }, [path, ownPages.length]);
  const link = (href: string, title: ReactNode, className = "") => {
    const current = path === href;
    return (
      <Link
        key={href}
        href={href}
        aria-current={current ? "page" : undefined}
        className={`flex h-full items-center whitespace-nowrap px-1 pb-2.5 outline-none transition-colors focus-visible:text-amber-300 focus-visible:underline focus-visible:underline-offset-4 sm:px-3 ${
          current ? "text-gray-50" : "text-gray-400 hover:text-gray-100"
        } ${className}`}
      >
        {title}
      </Link>
    );
  };
  return (
    <>
      <nav
        ref={nav}
        aria-label="Base Value Lab"
        className="flex h-full min-w-0 flex-1 justify-between gap-2 overflow-x-auto text-[13px] [scrollbar-width:none] sm:justify-start sm:gap-1 sm:text-sm"
      >
        {/* The lab's name is the link to its start page, as on the site nav. */}
        {link(
          HOME,
          <>
            <span className="sm:hidden">Start</span>
            <span className="hidden font-medium sm:inline">Base Value Lab</span>
          </>,
          "sm:mr-3",
        )}
        {PAGES.map((p) => link(p.href, p.title))}
        {ownPages.map((p, i) =>
          link(p.href, p.title, i === 0 ? "sm:ml-auto" : ""),
        )}
      </nav>
      <LabScale nav={nav} path={path} count={ownPages.length} />
    </>
  );
}

/**
 * The bar with the page links on every lab page. It sticks below
 * the site nav (57px), which only stays put from sm up. 49px tall itself;
 * the sticky offsets on the Charts page count on that.
 */
export function LabHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-gray-800 bg-[#101720]/95 backdrop-blur sm:top-[57px]">
      {/* As wide as the site nav above it, with the first link under its logo. */}
      <div className="mx-auto flex h-12 w-full max-w-7xl items-center px-4 sm:px-3 md:pl-[19px] lg:pl-[27px] lg:pr-5">
        <h1 className="sr-only">Base Value Lab</h1>
        <LabNav />
      </div>
    </header>
  );
}
