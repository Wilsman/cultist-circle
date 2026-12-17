/* eslint-disable @next/next/no-img-element */
"use client";

import { VersionTag } from "@/components/version-tag";
import { HalloweenCursorToggle } from "@/components/halloween-cursor-toggle";
import { ChristmasDecorToggle } from "@/components/christmas-decor-toggle";
import { HeaderFestiveDecor, TitleSnow } from "@/components/christmas-decor";
import { useLanguage } from "@/contexts/language-context";
import { UpdateAlertBar } from "@/components/app/update-alert-bar";
import { LabInvite } from "@/components/app/lab-invite";
import { ScavInvadersEasterEgg } from "@/components/scav-invaders/scav-invaders-easter-egg.component";

/**
 * Header section with logo, version info, the Discord badge and any unseen
 * update alerts.
 * Extracted from app.tsx for better organization.
 */
export function HeaderSection() {
  const { t } = useLanguage();

  return (
    <div className="text-center space-y-3">
      {/* Seasonal snow and lights stay inside this box, clear of the update
          bar below (it has a backdrop blur that falling snow would rerun). */}
      <div className="relative isolate flex flex-col gap-3">
        <HeaderFestiveDecor />
        <h1 className="flex items-center justify-center">
          <span className="relative">
            <img
              src="/images/cultist-calculator-title.webp"
              alt={t("Cultist Circle Calculator")}
              width={548}
              height={176}
              className="block w-auto h-32 sm:h-40 lg:h-28"
              fetchPriority="low"
              loading="lazy"
            />
            <TitleSnow />
          </span>
        </h1>
        {/* Version and Discord share one row on desktop to save height */}
        <div className="space-y-3 lg:flex lg:flex-wrap lg:items-center lg:justify-center lg:gap-x-5 lg:gap-y-2 lg:space-y-0">
          <div className="flex items-center justify-center gap-3 text-xs text-slate-400">
            <VersionTag />
          </div>
          <div className="flex items-center justify-center gap-3">
            <a
              href="https://discord.com/invite/3dFmr5qaJK"
              rel="nofollow"
              target="_blank"
              className="flex items-center gap-1 text-xs text-slate-400 hover:text-blue-400 hover:underline transition-all duration-200 group"
            >
              <img
                src="https://img.shields.io/discord/1298971881776611470?color=7289DA&label=Discord&logo=discord&logoColor=white"
                alt="Discord"
                style={{ maxWidth: "100%" }}
                className="h-5"
                fetchPriority="low"
                loading="lazy"
              />
            </a>
          </div>
          <LabInvite />
        </div>
        <div className="flex justify-center gap-4">
          <HalloweenCursorToggle />
          <ChristmasDecorToggle />
        </div>
      </div>
      <UpdateAlertBar className="mx-auto max-w-3xl" />
      <ScavInvadersEasterEgg />
    </div>
  );
}
