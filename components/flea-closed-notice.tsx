"use client";

import { AlertTriangle } from "lucide-react";
import { FuelProgress } from "@/components/fuel-progress";
import { useLanguage } from "@/contexts/language-context";

/**
 * Shown while the chosen game mode has no flea market (see isFleaOpen). Only
 * the fuel bar takes up space; its details say the rest. Without a fuel count
 * it is a plain notice.
 */
export function FleaClosedNotice({ className }: { className?: string }) {
  const { t } = useLanguage();
  const message = t(
    "The flea market is currently disabled in Season, so trader prices are used. Check your trader levels in Settings.",
  );
  return (
    <div className={className}>
      <FuelProgress
        message={message}
        fallback={
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-950/40 px-3 py-2 text-sm text-amber-100"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
              aria-hidden
            />
            <p className="min-w-0 flex-1">{message}</p>
          </div>
        }
      />
    </div>
  );
}
