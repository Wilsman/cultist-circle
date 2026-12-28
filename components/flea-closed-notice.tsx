"use client";

import { AlertTriangle } from "lucide-react";
import { FuelProgress } from "@/components/fuel-progress";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

/** Shown while the chosen game mode has no flea market (see isFleaOpen). */
export function FleaClosedNotice({ className }: { className?: string }) {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-950/40 px-3 py-2 text-sm text-amber-100",
        className,
      )}
    >
      <AlertTriangle
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p>
          {t(
            "The flea market is currently disabled in Season, so trader prices are used. Check your trader levels in Settings.",
          )}
        </p>
        <FuelProgress />
      </div>
    </div>
  );
}
