"use client";

import { useState } from "react";
import ItemSocket, { amuletBonus } from "@/components/item-socket";
import { useSacrificeBonus } from "@/hooks/use-sacrifice-bonus";

/** How a test that used an amulet is described wherever tests are listed. */
export const amuletLabel = (level: number) =>
  `Sacred Amulet, Hideout ${level} (+${amuletBonus(level)}%)`;

/**
 * The calculator's bonus dropdown, for saying an amulet was used in a test.
 * It starts empty whatever the calculator has saved, because a wrong "yes"
 * would stop a good test from counting.
 */
export function AmuletField({
  level,
  startLevel,
  onChange,
}: {
  /** Hideout Management level, or null when no amulet was used. */
  level: number | null;
  /** Level to start from. The calculator's saved one when not given. */
  startLevel?: number;
  onChange: (level: number | null) => void;
}) {
  const { hideoutLevel: savedLevel } = useSacrificeBonus();
  const [lastLevel, setLastLevel] = useState<number | null>(null);
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium">Did you use a Sacred Amulet?</p>
        <p className="text-xs text-gray-400">
          {level === null
            ? "Leave this at 0% if you didn’t."
            : "We save this test, but it won’t count towards the results. Check the bonus matches the one in game."}
        </p>
      </div>
      <div className="shrink-0">
        <ItemSocket
          value={{
            itemId: level === null ? "none" : "sacred-amulet",
            hideoutLevel: level ?? lastLevel ?? (startLevel || savedLevel),
          }}
          onChange={({ itemId, hideoutLevel }) => {
            setLastLevel(hideoutLevel);
            onChange(itemId === "none" ? null : hideoutLevel);
          }}
        />
      </div>
    </div>
  );
}
