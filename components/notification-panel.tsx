"use client";

import React from "react";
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
  /** A wide, transparent picture for the bar, in place of the warning sign. */
  barImageUrl?: string;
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
  /** Stays in the bar on later visits until it is dismissed. */
  pinned?: boolean;
}

export interface NotificationAction {
  label: string;
  action: () => void;
}

export const NOTIFICATIONS: Notification[] = [
  {
    // A new id, so people who saw the first wording see this one too.
    id: "adar-pk06-6h-14h-sacrifice",
    pinned: true,
    type: "hot-sacrifice",
    imageUrl: "https://assets.tarkov.dev/707265736574000000000072-icon.webp",
    imageAlt: "ADAR 2-15 PK-06",
    barImageUrl: "https://assets.tarkov.dev/707265736574000000000072-512.webp",
    title: "New: one ADAR 2-15 PK-06 from Skier LL1 gives 6h or 14h (400K+)",
    priority: 0,
    date: "2027-01-01",
    description: (_notification, t) =>
      formatMessageSlots(
        t(
          "One {weapon} from Skier LL1 (about ₽137,000) reaches 400K on its own and gives a 6h or 14h ritual. Pick the one with the PK-06 sight, not the cheaper wooden ADAR. Skier sells you one per restock. It's now in Hot Sacrifices.",
        ),
        { weapon: <strong>ADAR 2-15 PK-06</strong> },
      ),
  },
  {
    id: "season-2-changes",
    type: "info",
    imageUrl: "https://assets.tarkov.dev/62a09cb7a04c0c5c6e0a84f8-icon.webp",
    imageAlt: "Press pass (issued for NoiceGuy)",
    title: "Season 2: what's changed",
    priority: 0,
    date: "2026-12-28",
    description: (_notification, t) =>
      t(
        "Season mode is back. The flea is closed in Season, so prices there come from traders. In every mode, the G28 barter now costs 2 NoiceGuy passes instead of a Labs card, so check the new price before you buy.",
      ),
  },
  {
    id: "vaccines-incompatible",
    type: "warning",
    imageUrl: "https://assets.tarkov.dev/6acc4e8fada0d6309902b04d-icon.webp",
    imageAlt: "RDA-78 vaccine",
    title:
      "Sorry! TG-Vi-24 vaccine prototype and RDA-78 vaccine can't be sacrificed",
    priority: 0,
    date: "2026-12-29",
    description: (_notification, t) =>
      formatMessageSlots(
        t(
          "Auto Select kept suggesting the {prototype} and the {rda}, but the Cultist Circle doesn't accept either of them. Both are now marked as incompatible and left out of Auto Select by default. Sorry if you bought one, and thanks to everyone who reported it.",
        ),
        {
          prototype: <strong>TG-Vi-24 vaccine prototype (B.1.2 strain)</strong>,
          rda: <strong>RDA-78 vaccine (Replicative DNA Attenuator)</strong>,
        },
      ),
  },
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
];

export const UPDATE_IDS = NOTIFICATIONS.map((notification) => notification.id);
export const PINNED_UPDATE_IDS = NOTIFICATIONS.filter(
  (notification) => notification.pinned,
).map((notification) => notification.id);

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
