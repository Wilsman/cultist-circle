// How to put a custom build together: what the gun comes with, what to add,
// and which part each added one goes on. Also turns a gun someone picked, with
// its parts changed or not, into an item for the lab.

import {
  placeAll,
  slotLabel,
  type Build,
  type LabMode,
  type Subject,
} from "./base-value-lab";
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

/** A gun as a trader sells it or as found: the receiver and what's on it. */
export interface GunSetup {
  /** The preset, or the receiver when the gun has no preset. */
  itemId: string;
  gunId: string;
  parts: string[];
}

/** Every gun someone could start a build from. */
export function gunSetups(catalog: Catalog): GunSetup[] {
  const presets: GunSetup[] = [];
  const receivers: GunSetup[] = [];
  const withPreset = new Set<string>();
  for (const item of catalog.values()) {
    const contains = item.contains ?? [];
    if (item.gun) {
      const parts = contains.filter((id) => id !== item.id);
      receivers.push({ itemId: item.id, gunId: item.id, parts });
      continue;
    }
    const gunId = contains.find((id) => catalog.get(id)?.gun);
    if (!gunId) continue;
    const parts = [...contains];
    parts.splice(parts.indexOf(gunId), 1);
    presets.push({ itemId: item.id, gunId, parts });
    withPreset.add(gunId);
  }
  return [...presets, ...receivers.filter((r) => !withPreset.has(r.gunId))];
}

const partItems = (ids: readonly string[], catalog: Catalog) =>
  ids.flatMap((id) => catalog.get(id) ?? []);

/** Whether a part still fits on a gun that has `parts` on. */
export function canAttach(
  gunId: string,
  parts: readonly string[],
  partId: string,
  catalog: Catalog,
): boolean {
  const gun = catalog.get(gunId);
  const all = partItems([...parts, partId], catalog);
  return (
    Boolean(gun) &&
    all.length === parts.length + 1 &&
    placeAll(gun!, all) !== null
  );
}

/** Takes off the part at `index`, with everything that hangs from it. */
export function detachPart(
  gunId: string,
  parts: readonly string[],
  index: number,
  catalog: Catalog,
): string[] {
  const gun = catalog.get(gunId);
  const tagged = parts.flatMap((id, at) => {
    const item = catalog.get(id);
    return item ? [{ ...item, at }] : [];
  });
  const placed = gun && placeAll(gun, tagged);
  const off = new Set([index]);
  // A part always comes after the one it hangs from.
  for (const { item, host } of placed ?? [])
    if (host >= 0 && off.has(placed![host].item.at)) off.add(item.at);
  return parts.filter((_, at) => !off.has(at));
}

const sameParts = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * The lab item for a gun with exactly these parts on: stripped, a preset when
 * the parts match one, or else a custom build. Null when item data is missing.
 */
export function gunSubject({
  id,
  mode,
  gunId,
  parts,
  setups,
  catalog,
  nameOf,
}: {
  id: string;
  mode: LabMode;
  gunId: string;
  parts: readonly string[];
  setups: readonly GunSetup[];
  catalog: Catalog;
  nameOf: (itemId: string) => string | undefined;
}): Subject | null {
  const gun = catalog.get(gunId);
  const gunName = nameOf(gunId);
  if (!gun || !gunName) return null;
  const counts = new Map<string, number>();
  for (const part of parts) counts.set(part, (counts.get(part) ?? 0) + 1);
  const mods: Build["mods"] = [];
  for (const [itemId, count] of counts) {
    const item = catalog.get(itemId);
    const name = nameOf(itemId);
    if (!item || !name) return null;
    mods.push({ itemId, name, baseValue: item.basePrice, count });
  }
  const base = { id, mode, durability: 100, owned: 1 };
  if (!mods.length)
    return {
      ...base,
      itemId: gunId,
      name: gunName,
      kind: "weapon-bare",
      apiBaseValue: gun.basePrice,
    };
  const preset = setups.find(
    (s) => s.itemId !== gunId && s.gunId === gunId && sameParts(s.parts, parts),
  );
  const presetName = preset && nameOf(preset.itemId);
  if (preset && presetName)
    return {
      ...base,
      itemId: preset.itemId,
      name: presetName,
      kind: "weapon",
      apiBaseValue: catalog.get(preset.itemId)!.basePrice,
      frameValue: gun.basePrice,
      parts: mods.map(({ name, count }) => ({ name, count })),
    };
  return {
    ...base,
    itemId: gunId,
    name: [gunName, ...mods.map((m) => m.name)].join(" + "),
    kind: "weapon",
    apiBaseValue: mods.reduce(
      (n, m) => n + m.baseValue * m.count,
      gun.basePrice,
    ),
    build: { gunValue: gun.basePrice, mods },
  };
}
