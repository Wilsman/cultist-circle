"use client";

import Link from "next/link";
import { ChevronRight, FlaskConical } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";

/** Small pill on the front page asking visitors to help the Base Value Lab. */
export function LabInvite() {
  const { t } = useLanguage();

  return (
    <div className="flex items-center justify-center">
      <Link
        href="/base-value-lab"
        className="group relative flex items-center gap-1.5 overflow-hidden rounded-full border border-amber-400/30 bg-amber-950/30 py-1 pl-2 pr-1.5 text-xs text-amber-100 shadow-[0_0_12px_-4px_rgba(251,191,36,0.35)] transition-colors hover:border-amber-300/60 hover:bg-amber-900/30 hover:text-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50"
      >
        {/* Slow shine across the pill to catch the eye without moving the layout. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-amber-200/10 to-transparent motion-safe:animate-[lab-shine_4s_ease-in-out_infinite]"
        />
        <span className="relative flex h-4 w-4 items-center justify-center">
          <span
            aria-hidden
            className="absolute inline-flex h-full w-full rounded-full bg-amber-400/25 motion-safe:animate-ping"
          />
          <FlaskConical className="relative h-3.5 w-3.5 text-amber-300" aria-hidden />
        </span>
        <span className="relative">{t("Help us test base values")}</span>
        <ChevronRight
          className="relative h-3.5 w-3.5 text-amber-300/70 transition-transform group-hover:translate-x-0.5 group-hover:text-amber-200"
          aria-hidden
        />
      </Link>
    </div>
  );
}
