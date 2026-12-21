// How to put a custom build together: what the gun comes with, what to add,
// and which part each added one goes on.

import { placeAll, slotLabel, type Subject } from "./base-value-lab";
import type { Catalog, CatalogItem } from "./base-value-rule";

export interface BuildPart {
  itemId: string;
  name: string;
  /** Readable name of the slot it takes, e.g. "scope". */
  slot: string;
  /** Added parts that hang from this one. */
  children: BuildPart[];
}

export interface BuildSteps {
  /** The factory parts to leave on. Null when the gun is stripped first. */
  factory: { itemId: string; name: string }[] | null;
  /** Parts to add that go straight on the gun or its factory parts. */
  add: BuildPart[];
  /** How many parts to add in all. */
  addCount: number;
}

/** Null when the item data can't say where every part goes. */
export function buildSteps(
  subject: Subject,
  catalog: Catalog,
): BuildSteps | null {
  const gun = subject.itemId ? catalog.get(subject.itemId) : undefined;
  if (!subject.build || !gun) return null;
  const names = new Map<string, string>();
  const parts: CatalogItem[] = [];
  for (const mod of subject.build.mods) {
    const item = mod.itemId ? catalog.get(mod.itemId) : undefined;
    if (!item) return null;
    names.set(item.id, mod.name);
    for (let i = 0; i < mod.count; i++) parts.push(item);
  }
  const placed = placeAll(gun, parts);
  if (!placed) return null;

  // A receiver lists its factory parts. Only start from the default gun when
  // the build keeps all of them.
  const left = (gun.contains ?? []).filter((id) => id !== gun.id);
  const isFactory = placed.map(({ item }) => {
    const at = left.indexOf(item.id);
    if (at < 0) return false;
    left.splice(at, 1);
    return true;
  });
  const fromDefault = isFactory.includes(true) && left.length === 0;

  const nodes = placed.map(({ item, slot }): BuildPart => ({
    itemId: item.id,
    name: names.get(item.id)!,
    slot: slotLabel(slot),
    children: [],
  }));
  const factory: BuildSteps["factory"] = [];
  const add: BuildPart[] = [];
  let addCount = 0;
  placed.forEach(({ host }, i) => {
    const { itemId, name } = nodes[i];
    if (fromDefault && isFactory[i]) {
      factory.push({ itemId, name });
      return;
    }
    addCount++;
    const onAdded = host >= 0 && !(fromDefault && isFactory[host]);
    (onAdded ? nodes[host].children : add).push(nodes[i]);
  });
  return { factory: fromDefault ? factory : null, add, addCount };
}
