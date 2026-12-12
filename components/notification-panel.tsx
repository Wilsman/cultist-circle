"use client";

import React from "react";
import Link from "next/link";
import { useLanguage } from "@/contexts/language-context";
import { formatMessageSlots } from "@/lib/format-message-slots";

export interface Notification {
  id: string;
  type:
    | "success"
    | "warning"
    | "info"
    | "halloween"
    | "hot-sacrifice"
    | "weapon-warning";
  icon?: string;
  imageUrl?: string;
  imageAlt?: string;
  title: string;
  description:
    | string
    | React.ReactNode
    | ((
        notification: Notification,
        t: (key: string, vars?: Record<string, string | number>) => string,
      ) => React.ReactNode);
  actions?: NotificationAction[];
  priority?: number;
  estimatedCost?: number;
  /** Posted date (YYYY-MM-DD), shown with the details. */
  date?: string;
}

export interface NotificationAction {
  label: string;
  action: () => void;
}

export const NOTIFICATIONS: Notification[] = [
  {
    id: "mei-mei-poster-tissue-sample-incompatible",
    type: "warning",
    imageUrl: "https://assets.tarkov.dev/6ad9d46e5301ed3de9046687-icon.webp",
    imageAlt: "Mei Mei poster",
    title:
      "Sorry! Mei Mei poster and Infected tissue sample can't be sacrificed",
    priority: 0,
    date: "2026-12-12",
    description: (_notification, t) =>
      formatMessageSlots(
        t(
          "Auto Select kept suggesting the {poster} and the {tissue}, but the Cultist Circle doesn't accept either of them. Both are now marked as incompatible and left out of Auto Select by default. Sorry if you bought one, and thanks to everyone who reported it.",
        ),
        {
          poster: <strong>Mei Mei poster</strong>,
          tissue: <strong>Infected tissue sample</strong>,
        },
      ),
  },
  {
    id: "sas-thor-hot-sacrifice-disabled",
    type: "warning",
    imageUrl: "https://assets.tarkov.dev/60a283193cb70855c43a381d-icon.webp",
    imageAlt: "NFM THOR Integrated Carrier body armor",
    title: "SAS drive ➡️ THOR IC no longer works",
    priority: 0,
    date: "2026-09-29",
    description: (_notification, t) =>
      formatMessageSlots(
        t(
          "After the THOR IC base value change, the SAS drive ➡️ THOR IC hot sacrifice no longer works in {modes}. It has been disabled in Hot Sacrifices.",
        ),
        { modes: <strong>{t("PVP or PVE")}</strong> },
      ),
  },
  {
    id: "black-division-dogtag-recipe-season",
    type: "warning",
    imageUrl: "/images/recipes/bd-dogtag-ferrum.png",
    imageAlt: "Black Division dogtag",
    title: "Black Division ritual still works in PvP Season",
    priority: 0,
    date: "2026-10-28",
    description: (_notification, t) =>
      formatMessageSlots(
        t(
          "Sorry, we marked the 5x Ferrum dogtag ritual as expired by mistake. It still works in {mode}, it just doesn't work in regular PvP or PvE. The launcher codes no longer work, but you can find Ferrum dogtags on Black Division bodies or exchange BP documents for them in the Battlepass. {view}",
        ),
        {
          mode: <strong>{t("PvP Season")}</strong>,
          view: (
            <Link
              href="/recipes"
              className="font-semibold underline transition-colors hover:text-amber-200"
            >
              {t("View the special recipe →")}
            </Link>
          ),
        },
      ),
  },
  {
    id: "black-division-wedge-figurine-recipes",
    type: "info",
    imageUrl: "https://assets.tarkov.dev/68a602cbfb13db424b090c13-icon.webp",
    imageAlt: "First Spear Siege-R plate carrier (Black Division)",
    title: "New figurine recipes: Black Division and Wedge",
    priority: 0,
    date: "2026-10-30",
    description: (_notification, t) =>
      formatMessageSlots(
        t(
          "New rituals found: in 66 mins the Black Division Operator figurine returns a First Spear Siege-R plate carrier, the Black Division Team Leader figurine returns a Spiritus Systems LV-119 plate carrier (Black Division V1) and the Wedge figurine returns a Model 8230 CS gas grenade. {view}",
        ),
        {
          view: (
            <Link
              href="/recipes"
              className="font-semibold underline transition-colors hover:text-amber-200"
            >
              {t("View the new recipes →")}
            </Link>
          ),
        },
      ),
  },
];

export const UPDATE_IDS = NOTIFICATIONS.map((notification) => notification.id);

/** Formats a YYYY-MM-DD posted date, e.g. "29 Sep 2026" ("29 Sep" if short). */
export function formatPostedDate(date: string, short = false): string {
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        ...(short ? {} : { year: "numeric" }),
      });
}

/** A notification's description and action buttons. */
export function NotificationDetails({
  notification,
  showDate = true,
}: {
  notification: Notification;
  showDate?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <>
      {showDate && notification.date && (
        <time
          dateTime={notification.date}
          className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500"
        >
          {formatPostedDate(notification.date)}
        </time>
      )}
      <div className="text-xs leading-relaxed text-slate-300 marker:text-slate-400 [&_a]:text-slate-100 [&_a]:underline [&_a]:decoration-slate-500 [&_a]:underline-offset-2 [&_strong]:font-semibold [&_strong]:text-slate-100">
        {typeof notification.description === "function"
          ? notification.description(notification, t)
          : notification.description}
      </div>

      {notification.actions && notification.actions.length > 0 && (
        <div className="flex gap-2 mt-3 pt-2 border-t border-slate-700/60">
          {notification.actions.map((action, index) => (
            <button
              key={index}
              onClick={(event) => {
                event.stopPropagation();
                action.action();
              }}
              className={`text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                notification.type === "hot-sacrifice"
                  ? "bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
                  : notification.type === "weapon-warning"
                    ? "bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                    : "bg-slate-500/20 text-slate-300 hover:bg-slate-500/30"
              }`}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
