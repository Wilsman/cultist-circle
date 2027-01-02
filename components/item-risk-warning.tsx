"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertTriangle, BadgeCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SimplifiedItem } from "@/types/SimplifiedItem";
import { useLanguage } from "@/contexts/language-context";
import { formatMessageSlots } from "@/lib/format-message-slots";
import { lookalikeNote } from "@/components/hot-sacrifices-panel";
import { getItemRisks, ITEM_RISK_ORDER, type ItemRisk } from "@/lib/item-risk";

interface ItemRiskWarningProps {
  selectedItems: SimplifiedItem[];
  /** These exact items are a community-verified combo. */
  verified?: boolean;
}

/** The cheapest trader selling the item, e.g. "Skier LL1". */
function traderOf(item: SimplifiedItem): string | null {
  const offers = (item.buyFor ?? []).filter(
    ({ vendor, priceRUB }) =>
      vendor.normalizedName !== "flea-market" && priceRUB > 0,
  );
  if (offers.length === 0) return null;
  const { vendor } = offers.reduce((a, b) =>
    b.priceRUB < a.priceRUB ? b : a,
  );
  const name = vendor.normalizedName;
  const level = vendor.minTraderLevel;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}${level ? ` LL${level}` : ""}`;
}

/** One card that groups selected items by why their result may be off. */
export function ItemRiskWarning({
  selectedItems,
  verified = false,
}: ItemRiskWarningProps) {
  const { t } = useLanguage();

  const groups = new Map<ItemRisk, string[]>();
  const notes = new Set<string>();
  for (const item of selectedItems) {
    const note = lookalikeNote(item.englishName ?? item.name);
    if (note) notes.add(note);
    for (const risk of getItemRisks(item)) {
      // The combo was tested as a whole, so its gear isn't a guess.
      if (verified && risk === "unverified-value") continue;
      const names = groups.get(risk) ?? [];
      // Short names don't tell two versions of a gun apart.
      const trader = risk === "tested-minimum" ? traderOf(item) : null;
      const name =
        risk === "tested-minimum"
          ? `${item.name}${trader ? ` (${trader})` : ""}`
          : item.shortName || item.name;
      if (!names.includes(name)) names.push(name);
      groups.set(risk, names);
    }
  }

  if (groups.size === 0) return null;
  // A tested gun is good news with one condition, not a warning.
  const testedOnly = groups.size === 1 && groups.has("tested-minimum");

  const explain = (risk: ItemRisk) => {
    if (risk === "unverified-value") {
      return t(
        "Base values for weapons, armour and rigs aren't confirmed, so the timer may not match."
      );
    }
    if (risk === "tested-minimum") {
      return t(
        "This is the least these guns are worth in our tests. It only counts for the exact gun as sold: every factory part on, unloaded and at 100% durability."
      );
    }
    if (risk === "has-uses") {
      return t(
        "The cheapest flea listing may be a partly used copy. A full one can cost a lot more."
      );
    }
    return t(
      "Price and base value shown are for a single round. A stack is worth more and costs more."
    );
  };

  return (
    <Alert
      className={cn(
        "mb-4",
        testedOnly
          ? "border-emerald-500/20 bg-emerald-950/30 text-emerald-100"
          : "border-amber-500/20 bg-amber-950/30 text-amber-200",
      )}
    >
      {testedOnly ? (
        <BadgeCheck className="h-4 w-4 text-emerald-400" />
      ) : (
        <AlertTriangle className="h-4 w-4 text-amber-400" />
      )}
      <AlertDescription className="space-y-2 text-xs">
        <strong className="block">
          {testedOnly
            ? t("Use these guns exactly as sold")
            : t("These items may not give the expected result")}
        </strong>
        <ul className="space-y-2">
          {ITEM_RISK_ORDER.filter((risk) => groups.has(risk)).map((risk) => (
            <li key={risk} data-risk={risk}>
              <div>{explain(risk)}</div>
              <div
                className={testedOnly ? "text-emerald-400" : "text-amber-400"}
              >
                {groups.get(risk)!.join(", ")}
              </div>
              {risk === "unverified-value" && (
                <div className="mt-1">
                  {formatMessageSlots(
                    t(
                      "You can check the {list} list for known, community-tested combos."
                    ),
                    { list: <strong>{t("Hot Sacrifices")}</strong> }
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {[...notes].map((note) => (
          <strong key={note} className="block">
            {t(note)}
          </strong>
        ))}
      </AlertDescription>
    </Alert>
  );
}
