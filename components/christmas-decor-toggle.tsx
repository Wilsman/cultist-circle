"use client";

import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/language-context";
import { useChristmasDecor } from "@/hooks/use-christmas-decor";

/** Header switch for the Christmas snow and lights. Hidden outside the season. */
export function ChristmasDecorToggle() {
  const { t } = useLanguage();
  const { inSeason, enabled, setEnabled } = useChristmasDecor();

  if (!inSeason) return null;

  return (
    <label
      htmlFor="christmas-decor-toggle"
      className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-400 hover:text-sky-300 transition-colors"
    >
      <span aria-hidden="true">❄️</span>
      {t("Snow & lights")}
      <Switch
        id="christmas-decor-toggle"
        checked={enabled}
        onCheckedChange={setEnabled}
        className="data-[state=checked]:bg-sky-500"
      />
    </label>
  );
}
