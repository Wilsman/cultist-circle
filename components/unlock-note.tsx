"use client";

import type { Unlock } from "@/components/hot-sacrifices-panel";
import { useLanguage } from "@/contexts/language-context";
import { formatMessageSlots } from "@/lib/format-message-slots";

/** Says which quest unlocks an item, with a link to the quest. */
export function UnlockNote({ unlock }: { unlock: Unlock }) {
  const { t } = useLanguage();
  return (
    <span>
      {formatMessageSlots(t(unlock.note), {
        quest: (
          <a
            href={unlock.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-white"
          >
            {t(unlock.quest)}
          </a>
        ),
      })}
    </span>
  );
}
