/* eslint-disable @next/next/no-img-element */
"use client";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { EventCountdowns } from "@/components/app/event-countdowns";
import type { GitHubContributor } from "@/lib/github-contributors";
import { useLanguage } from "@/contexts/language-context";
import { ExternalLink, MessageSquare } from "lucide-react";
import Link from "next/link";

interface FooterSectionProps {
  contributors?: GitHubContributor[];
  onFeedbackClick: () => void;
}

function ContributorAvatars({
  contributors,
}: {
  contributors: GitHubContributor[];
}) {
  const { t } = useLanguage();
  return (
    <TooltipProvider>
      {/* isolate keeps the overlap z-indexes from rising above page dropdowns */}
      <div className="isolate flex items-center">
        {contributors.map((contributor, index) => (
          <Tooltip key={contributor.login}>
            <TooltipTrigger asChild>
              <a
                href={contributor.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${contributor.login} on GitHub`}
                className={`relative block transition-transform duration-150 hover:z-50 hover:-translate-y-0.5 ${
                  index === 0 ? "" : "-ml-2.5"
                }`}
                style={{ zIndex: contributors.length - index }}
              >
                <img
                  src={contributor.avatarUrl}
                  alt={`${contributor.login} GitHub avatar`}
                  className="h-8 w-8 rounded-full border border-slate-800 bg-slate-900 object-cover"
                />
              </a>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-center">
              <div className="font-semibold text-slate-100">
                {contributor.login}
              </div>
              <div className="text-[11px] text-slate-400">
                {t(
                  contributor.contributions === 1
                    ? "{count} contribution"
                    : "{count} contributions",
                  { count: contributor.contributions },
                )}
              </div>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  );
}

const creditLinkClass =
  "font-semibold text-slate-100 transition-colors hover:text-cyan-200";

const TOOL_LINKS = [
  { label: "EFT Boss", href: "https://eftboss.com/" },
  { label: "Kappas", href: "https://kappas.pages.dev/" },
  { label: "Tarkov Codes", href: "https://tarkovcodes.pages.dev/" },
];

const COMMUNITY_LINKS = [
  { label: "Discord", href: "https://discord.com/invite/3dFmr5qaJK" },
  { label: "GitHub", href: "https://github.com/Wilsman/cultist-circle" },
];

const footerLinkClass =
  "group inline-flex items-center gap-1.5 rounded-md py-1 text-slate-300 transition-colors hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300";

function FooterLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={footerLinkClass}
    >
      {label}
      <ExternalLink
        className="h-3 w-3 opacity-50 transition-opacity group-hover:opacity-100"
        aria-hidden
      />
    </a>
  );
}

/**
 * Footer section with disclaimer, credits, external links,
 * and feedback button.
 * Extracted from app.tsx for better organization.
 */
export function FooterSection({
  contributors = [],
  onFeedbackClick,
}: FooterSectionProps) {
  const { t } = useLanguage();

  return (
    <footer className="mt-6 border-t border-white/[0.06] bg-[#09111b]/95 text-slate-300">
      <div className="mx-auto w-full max-w-7xl [--radius:0.5rem]">
        <div className="flex flex-col gap-4 px-4 py-4 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4 lg:flex-nowrap">
            {contributors.length > 0 && (
              <div
                className="flex shrink-0 flex-wrap items-center gap-2.5 sm:border-r sm:border-white/10 sm:pr-4"
                title={t(
                  "Thanks to everyone helping with fixes, testing, and recipe updates.",
                )}
              >
                <ContributorAvatars contributors={contributors} />
                <span className="text-xs font-medium text-slate-300">
                  <span className="font-semibold text-slate-100">
                    {contributors.length}
                  </span>{" "}
                  {t("Contributors").toLowerCase()}
                </span>
              </div>
            )}
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-relaxed sm:text-[13px]">
                <span>
                  {t("Prices provided by")}{" "}
                  <a
                    href="https://tarkov.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={creditLinkClass}
                  >
                    Tarkov.dev
                  </a>
                </span>
                <span>
                  {t("Research provided by")}{" "}
                  <a
                    href="https://bio.link/verybadscav"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={creditLinkClass}
                  >
                    VeryBadSCAV
                  </a>
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                {t("Fan-made tool - Not affiliated with Battlestate Games")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <Button
              onClick={onFeedbackClick}
              size="sm"
              className="min-h-10 gap-2 rounded-md border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.08] focus-visible:ring-cyan-300 sm:text-[13px]"
            >
              <MessageSquare
                className="h-4 w-4 shrink-0 text-cyan-300"
                aria-hidden
              />
              {t("Feedback")}
            </Button>
          </div>
        </div>

        <nav
          aria-label={t("Useful links")}
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-white/10 px-4 py-3 text-xs sm:px-6 sm:text-[13px]"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-xs font-semibold text-slate-400">
              {t("Useful tools")}
            </span>
            {TOOL_LINKS.map((link) => (
              <FooterLink key={link.href} {...link} />
            ))}
          </div>
          <EventCountdowns />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href="/recipes" className={footerLinkClass}>
              {t("Submit a recipe")}
            </Link>
            {COMMUNITY_LINKS.map((link) => (
              <FooterLink key={link.href} {...link} />
            ))}
          </div>
        </nav>
        <p className="min-h-[88px] border-t border-white/[0.06] px-4 pt-3 pb-16 text-center text-[11px] text-slate-400 sm:flex sm:min-h-20 sm:items-center sm:justify-center sm:px-40 sm:py-4">
          {t("Background by {name}", { name: "Zombiee" })}
        </p>
      </div>
    </footer>
  );
}
