"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MinimalItem } from "@/hooks/use-tarkov-api";
import {
  canAttach,
  detachPart,
  gunSetups,
  gunSubject,
  type GunSetup,
} from "@/lib/base-value-build";
import type { LabMode, Subject } from "@/lib/base-value-lab";
import type { Catalog } from "@/lib/base-value-rule";
import { cheapestOffer, gunVersion } from "@/lib/base-value-site";

const MAX_GUNS = 8;
const MAX_PARTS = 6;

/** Every typed word has to be in the name, in any order. */
const matcher = (search: string) => {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return (item: MinimalItem) => {
    const name = `${item.name} ${item.shortName}`.toLowerCase();
    return words.every((word) => name.includes(word));
  };
};

/**
 * Picks any gun, as a trader sells it or changed part by part, for a test on
 * one the lab doesn't have yet.
 */
export function GunBuilder({
  mode,
  items,
  catalog,
  onAdd,
  onClose,
}: {
  mode: LabMode;
  items: readonly MinimalItem[];
  catalog: Catalog;
  onAdd: (subject: Subject) => void;
  onClose: () => void;
}) {
  const [gunSearch, setGunSearch] = useState("");
  const [partSearch, setPartSearch] = useState("");
  const [chosen, setChosen] = useState<GunSetup | null>(null);
  const [parts, setParts] = useState<string[]>([]);

  const byId = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const setups = useMemo(() => gunSetups(catalog), [catalog]);
  const guns = useMemo(
    () =>
      setups
        .flatMap((setup) => {
          const item = byId.get(setup.itemId);
          if (!item) return [];
          return [{ setup, item, offer: cheapestOffer(item, { flea: false }) }];
        })
        // What traders sell comes first.
        .sort(
          (a, b) =>
            Number(!a.offer) - Number(!b.offer) ||
            a.item.name.localeCompare(b.item.name),
        ),
    [setups, byId],
  );
  const gunMatches = useMemo(() => {
    const matches = matcher(gunSearch);
    return guns.filter((g) => matches(g.item)).slice(0, MAX_GUNS);
  }, [guns, gunSearch]);

  const partMatches = useMemo(() => {
    if (!chosen || partSearch.trim().length < 2) return [];
    const matches = matcher(partSearch);
    const found: MinimalItem[] = [];
    for (const item of items) {
      if (found.length === MAX_PARTS) break;
      if (matches(item) && canAttach(chosen.gunId, parts, item.id, catalog))
        found.push(item);
    }
    return found;
  }, [chosen, partSearch, items, parts, catalog]);

  const subject = useMemo(
    () =>
      chosen &&
      gunSubject({
        id: "new",
        mode,
        gunId: chosen.gunId,
        parts,
        setups,
        catalog,
        nameOf: (id) => byId.get(id)?.name,
      }),
    [chosen, mode, parts, setups, catalog, byId],
  );

  return (
    <div className="space-y-3 rounded-lg border border-gray-700 bg-gray-950/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">
            {chosen
              ? (byId.get(chosen.itemId)?.name ?? "Gun")
              : "Which gun did you use?"}
          </p>
          <p className="mt-1 text-xs text-gray-400">
            {chosen
              ? "These parts are on it. Take off or add parts until it matches yours."
              : "Pick it as you bought it. You can change its parts next."}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close gun picker"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {!chosen ? (
        <>
          <Input
            value={gunSearch}
            onChange={(e) => setGunSearch(e.target.value)}
            placeholder="Search for a gun, e.g. ADAR PK-06"
            aria-label="Search for a gun"
          />
          {gunMatches.length > 0 ? (
            <ul className="overflow-hidden rounded-md border border-gray-700">
              {gunMatches.map(({ setup, item, offer }) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="flex w-full flex-wrap justify-between gap-x-3 px-3 py-2 text-left text-sm hover:bg-gray-800"
                    onClick={() => {
                      setChosen(setup);
                      setParts(setup.parts);
                    }}
                  >
                    <span>{item.name}</span>
                    <span className="text-xs text-gray-400">
                      {offer
                        ? `${offer.source} · ${Math.round(offer.cost).toLocaleString("en-US")} ₽`
                        : "Not sold for cash by traders"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-400">No gun matches that.</p>
          )}
        </>
      ) : (
        <>
          {parts.length > 0 ? (
            <ul className="divide-y divide-gray-800 rounded-md border border-gray-700">
              {parts.map((id, i) => {
                const name = byId.get(id)?.name ?? "Unknown part";
                return (
                  <li
                    key={`${id}-${i}`}
                    className="flex items-center gap-2 py-1 pl-3 pr-1 text-sm"
                  >
                    <span className="min-w-0 flex-1">{name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Take off ${name}`}
                      onClick={() =>
                        setParts(detachPart(chosen.gunId, parts, i, catalog))
                      }
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-gray-400">
              No parts on it: a stripped gun.
            </p>
          )}
          <Input
            value={partSearch}
            onChange={(e) => setPartSearch(e.target.value)}
            placeholder="Search for a part to add"
            aria-label="Search for a part"
          />
          {partMatches.length > 0 ? (
            <ul className="overflow-hidden rounded-md border border-gray-700">
              {partMatches.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-800"
                    onClick={() => {
                      setParts([...parts, item.id]);
                      setPartSearch("");
                    }}
                  >
                    {item.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            partSearch.trim().length >= 2 && (
              <p className="text-sm text-gray-400">
                No part with that name fits. Take off what’s in its place first.
              </p>
            )
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!subject}
              onClick={() =>
                subject && onAdd({ ...subject, id: crypto.randomUUID() })
              }
            >
              Use this gun
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setChosen(null)}
            >
              Pick another
            </Button>
            <span className="text-xs text-gray-400">
              {subject
                ? gunVersion(subject)?.tag
                : "Item data is missing for one of these parts."}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
