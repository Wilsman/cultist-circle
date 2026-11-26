"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { ChevronDown, Link2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { REWARD_TIERS } from "@/components/rewards-chart";
import { DEFAULT_EXCLUDED_ITEMS } from "@/config/excluded-items";
import { RITUAL_6H_EXCLUSIONS } from "@/config/ritual-exclusions";
import { ENABLE_STASH_SCAN } from "@/config/feature-flags";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

type Translate = ReturnType<typeof useLanguage>["t"];

interface FaqEntry {
  id: string;
  question: string;
  /** Extra English search words, so searches like "amulet" find the answer. */
  keywords?: string;
  /** Item names listed inside the answer; searching them opens the answer. */
  items?: string[];
  answer: React.ReactNode;
}

interface FaqSection {
  id: string;
  title: string;
  entries: FaqEntry[];
}

// Display groups for the built-in exclusion list. Anything in
// DEFAULT_EXCLUDED_ITEMS that isn't listed here falls into "Other items", so
// the FAQ never hides an excluded item.
const INCOMPATIBLE_GROUPS: { title: string; items: string[] }[] = [
  { title: "Money", items: ["Roubles", "Dollars", "Euros", "GP coin"] },
  {
    title: "Flares and signal cartridges",
    items: [
      "26x75 mm flares cartridges",
      "RSP-30 reactive signal cartridge (Blue)",
      "RSP-30 reactive signal cartridge (Special Yellow)",
      "RSP-30 reactive signal cartridge (Firework)",
    ],
  },
  { title: "Fuel", items: ["Metal fuel tank", "Expeditionary fuel tank"] },
  {
    title: "Tools and devices",
    items: [
      "Tripwire installation kit",
      "Vortex Ranger 1500 rangefinder",
      "Digital secure DSP radio transmitter",
      '"The Eye" mortar strike signaling device',
      "Mark of the unheard",
      "Radar station spare parts",
      "GARY ZONT portable electronic warfare device",
      "Signal Jammer",
      "KOSA UAV electronic jamming device",
      "Sacred Amulet",
    ],
  },
  {
    title: "Backpacks",
    items: [
      "Takedown sling backpack (MultiCam)",
      "Takedown sling backpack (Black)",
      "Blackjack 50",
      "Pilgrim",
      "SSO Attack 2 raid backpack (Khaki)",
      "6SH118 raid backpack",
      "Mystery Ranch SATL",
      "F4 Terminator",
      "Gunslinger II",
      "RUSH 100",
      "Santa's Bag",
    ],
  },
  {
    title: "Cases and boxes",
    items: [
      "Sealed box",
      "Contraband box",
      "Locked case",
      "Case key",
      "Sealed weapon case",
      "Key case",
      "Precursor container",
    ],
  },
  {
    title: "Keys, documents and quest items",
    items: [
      "Key 01",
      "Key 02",
      "Key 03",
      "Key 04",
      "Reshala's bunkhouse key",
      "Zmeisky 3 apartment key",
      "Rus Post car key",
      "RB-PKPTS key",
      "TerraGroup corporate apartment key",
      "Elektronik's key",
      "Blank RFID keycard",
      "Labrys research notes",
      "Interchange underground utility plan",
      "Thumb drive with military data",
      "Audio recorder",
      "Scourge's smartphone",
      "SZ-1 explosive charge",
      "Final Moment poster",
      "Taurus poster",
      "Tark Souls poster",
      "Last Breath poster",
    ],
  },
  {
    title: "Holiday items",
    items: ["Christmas gift", "Small Christmas gift", "Nut can"],
  },
];

const matches = (text: string, term: string) =>
  text.toLowerCase().includes(term);

function shortTimer(timer: string) {
  const hours = timer.match(/\d+/g);
  return hours ? hours.map((h) => `${h}h`).join(" / ") : timer;
}

function RitualLadder({ t }: { t: Translate }) {
  const last = REWARD_TIERS.length - 1;
  return (
    <section aria-labelledby="ladder-title" className="mt-10">
      <h2
        id="ladder-title"
        className="text-base font-semibold text-white sm:text-lg"
      >
        {t("What your sacrifice's base value gets you")}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-400">
        {t(
          "The circle adds up the base value of up to 5 items. The total sets the timer, and the timer tells you what kind of reward is coming.",
        )}
      </p>

      <ol className="mt-6 flex flex-col gap-1.5 sm:grid sm:grid-cols-8 sm:items-end sm:gap-1">
        {REWARD_TIERS.map((tier, index) => {
          const isTop = index === last;
          const isHigh = index === last - 1;
          const next = REWARD_TIERS[index + 1];
          const format = (value: number) => value.toLocaleString("en-US");
          const range =
            isTop || isHigh
              ? `${format(tier.thresholdValue)}₽+`
              : `${format(tier.thresholdValue)}–${format(next.thresholdValue - 1)}₽`;
          // 0 for the first tier, 1 for the top one: drives bar height (desktop)
          // and bar width (mobile) so the ladder visibly climbs.
          const step = (index + 1) / REWARD_TIERS.length;
          return (
            <li
              key={tier.thresholdValue}
              className="flex items-center gap-3 sm:flex-col-reverse sm:items-stretch sm:gap-2"
              style={{ "--step": step } as React.CSSProperties}
            >
              <span className="w-20 shrink-0 text-xs tabular-nums text-slate-500 sm:w-auto sm:text-[11px]">
                {range}
              </span>
              <div className="min-w-0 flex-1 sm:flex-none">
              <div
                className={cn(
                  "flex h-9 w-[calc(30%+var(--step)*70%)] items-center rounded-md px-3 sm:h-[calc(2.5rem+var(--step)*6rem)] sm:w-full sm:items-start sm:px-2 sm:pt-2",
                  isTop
                    ? "bg-amber-400 text-slate-950"
                    : isHigh
                      ? "bg-violet-400/25 text-violet-100 ring-1 ring-inset ring-violet-400/40"
                      : "bg-slate-700/60 text-slate-200",
                )}
              >
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    isTop ? "text-base sm:text-lg" : "text-sm sm:text-base",
                  )}
                >
                  {shortTimer(tier.timer)}
                </span>
              </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
        <p className="border-l-2 border-violet-400/60 pl-3">
          {t(
            "At 350,001₽ or more, the ritual takes 14 hours and has a better chance of rare, high-value items.",
          )}
        </p>
        <p className="border-l-2 border-amber-400 pl-3">
          {t(
            "At 400,000₽ or more, there is a 25% chance of items for your active quests and unfinished hideout modules. That ritual takes 6 hours; otherwise it takes 14 hours.",
          )}
        </p>
      </div>
    </section>
  );
}

function ItemChips({
  items,
  tone,
}: {
  items: string[];
  tone: "red" | "sky";
}) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className={cn(
            "rounded-md border px-2 py-1 text-xs",
            tone === "red"
              ? "border-red-400/20 bg-red-400/10 text-red-100"
              : "border-sky-400/20 bg-sky-400/10 text-sky-100",
          )}
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

function FaqQuestion({ entry }: { entry: FaqEntry }) {
  const { t } = useLanguage();

  const copyLink = () => {
    const url = `${window.location.origin}/faq#${entry.id}`;
    navigator.clipboard.writeText(url);
    toast.success(t("Link copied!"));
  };

  return (
    <AccordionPrimitive.Item
      value={entry.id}
      id={entry.id}
      className="scroll-mt-24 border-b border-white/10 last:border-b-0"
    >
      <AccordionPrimitive.Header className="group flex items-center gap-1">
        <AccordionPrimitive.Trigger className="flex flex-1 items-center justify-between gap-4 py-4 text-left text-sm font-medium text-slate-100 transition-colors hover:text-amber-300 data-[state=open]:text-amber-300 [&[data-state=open]>svg]:rotate-180">
          {entry.question}
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200" />
        </AccordionPrimitive.Trigger>
        <button
          type="button"
          onClick={copyLink}
          className="rounded-md p-2 text-slate-600 transition-colors hover:text-amber-300 focus-visible:text-amber-300"
          title={t("Copy link to this section")}
          aria-label={t("Copy link to this section")}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
      </AccordionPrimitive.Header>
      <AccordionPrimitive.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
        <div className="max-w-[68ch] space-y-3 pb-5 text-sm leading-relaxed text-slate-400 [&_strong]:font-semibold [&_strong]:text-slate-200">
          {entry.answer}
        </div>
      </AccordionPrimitive.Content>
    </AccordionPrimitive.Item>
  );
}

const linkClass = "text-amber-300 underline-offset-4 hover:underline";

export default function FAQPage() {
  const { t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState("");
  const [openIds, setOpenIds] = useState<string[]>([]);
  const term = searchTerm.trim().toLowerCase();

  const incompatibleItems = useMemo(
    () => Array.from(DEFAULT_EXCLUDED_ITEMS).sort(),
    [],
  );
  // "LedX*" is a prefix match in the config; show it as a plain name.
  const ritual6hItems = useMemo(
    () =>
      Array.from(RITUAL_6H_EXCLUSIONS, (item) => item.replace(/\*$/, "")).sort(),
    [],
  );

  const incompatibleGroups = useMemo(() => {
    const active = new Set(incompatibleItems);
    const grouped = new Set<string>();
    const groups = INCOMPATIBLE_GROUPS.map((group) => {
      const items = group.items.filter((item) => active.has(item));
      items.forEach((item) => grouped.add(item));
      return { title: group.title, items };
    });
    groups.push({
      title: "Other items",
      items: incompatibleItems.filter((item) => !grouped.has(item)),
    });
    return groups
      .map((group) => ({
        ...group,
        items: term
          ? group.items.filter((item) => matches(item, term))
          : group.items,
      }))
      .filter((group) => group.items.length > 0);
  }, [incompatibleItems, term]);

  const visible6hItems = term
    ? ritual6hItems.filter((item) => matches(item, term))
    : ritual6hItems;

  const sections: FaqSection[] = [
    {
      id: "ritual",
      title: t("How the circle works"),
      entries: [
        {
          id: "durations",
          question: t("How do ritual durations work?"),
          keywords: "timer hours 2h 3h 4h 5h 8h 12h 14h 6h minutes",
          answer: (
            <>
              <p>
                {t(
                  "The timer depends on the total base value of your sacrifice, and it tells you what kind of reward is coming.",
                )}
              </p>
              <ul className="list-disc space-y-1.5 pl-6">
                <li>
                  {t(
                    "Below 350,001₽ the timer runs from 2 to 12 hours and the reward is ordinary loot. More value means a longer timer and better items.",
                  )}
                </li>
                <li>
                  {t(
                    "At 350,001₽ or more, the ritual takes 14 hours and has a better chance of rare, high-value items.",
                  )}
                </li>
                <li>
                  {t(
                    "At 400,000₽ or more, there is a 25% chance of items for your active quests and unfinished hideout modules. That ritual takes 6 hours; otherwise it takes 14 hours.",
                  )}
                </li>
                <li>
                  {t(
                    "Special recipes have their own timers, such as 6 minutes, 66 minutes or 666 minutes.",
                  )}
                </li>
              </ul>
              <p className="text-xs text-slate-500">
                {t(
                  "The tiers below 350,001₽ come from community testing. The official wiki documents the 350,001₽ and 400,000₽ steps.",
                )}
              </p>
            </>
          ),
        },
        {
          id: "thresholds",
          question: t("What are the value thresholds for a 6h ritual?"),
          keywords: "400k 400000 25% chance quest hideout",
          answer: (
            <>
              <p>
                {t(
                  "Your sacrifice needs a total base value of 400,000₽ or more. Each ritual at that value has a 25% chance to be a 6-hour quest and hideout ritual. The other 75% are 14-hour rituals.",
                )}
              </p>
              <p>
                {t(
                  "There is no evidence that going further above 400,000₽ raises the 25% chance.",
                )}
              </p>
              <p>
                {t(
                  "A 6-hour ritual brings items for active quests and unfinished hideout modules, so it helps most while you still need items for them.",
                )}
              </p>
            </>
          ),
        },
        {
          id: "base-value",
          question: t("How is 'Base Value' calculated?"),
          keywords: "base price handbook trader flea",
          answer: (
            <>
              <p>
                {t(
                  "Base value is the game's internal price for an item. It isn't the flea market price, and it isn't what a trader pays you: traders pay a fixed share of it, so their price is always lower.",
                )}
              </p>
              <p>
                {t(
                  "The calculator takes base values from tarkov.dev. You can compare every item on the Base Values page.",
                )}
              </p>
              <p>
                <Link href="/base-values" className={linkClass}>
                  {t("Base Values")}
                </Link>
              </p>
            </>
          ),
        },
        {
          id: "amulet",
          question: t("Does the Sacred Amulet help?"),
          keywords: "amulet bonus hideout management skill socket 15%",
          answer: (
            <>
              <p>
                {t(
                  "Yes. A Sacred Amulet in the circle's amulet slot adds 15% to the value of your sacrifice, and each sacrifice uses one of its uses. A higher Hideout Management skill raises the bonus further.",
                )}
              </p>
              <p>
                {t(
                  "In the calculator, open the bonus socket next to the sacrifice slots, choose the Sacred Amulet and set your Hideout Management level under Hideout. The totals then include the bonus.",
                )}
              </p>
            </>
          ),
        },
        {
          id: "recipes",
          question: t("What are special recipes?"),
          keywords: "recipe unique sacrifice 6 66 666 minutes figurine once",
          answer: (
            <>
              <p>
                {t(
                  "Some exact items always give a set reward instead of random loot, on special timers such as 6, 66 or 666 minutes. Most work only once per profile, and a few can be repeated.",
                )}
              </p>
              <p>
                {t(
                  "The Recipes page lists the known ones. You can mark the ones you've done, report whether a recipe worked, and submit a new one for review.",
                )}
              </p>
              <p>
                <Link href="/recipes" className={linkClass}>
                  {t("Recipes")}
                </Link>
              </p>
            </>
          ),
        },
      ],
    },
    {
      id: "calculator",
      title: t("Using the calculator"),
      entries: [
        {
          id: "how-to-use",
          question: t("How do I use the calculator?"),
          keywords: "start guide threshold slots pin auto select",
          answer: (
            <ol className="list-decimal space-y-2 pl-7">
              <li>
                {t(
                  "Pick your game mode (PVP, PVE or Season) and a target: 350,001+ for a 14h ritual, or 400,000+ for a chance at 6h.",
                )}
              </li>
              <li>
                {t(
                  "Search for items and add them to the sacrifice slots, or press Auto Select to fill the slots with the cheapest mix that reaches your target.",
                )}
              </li>
              <li>
                {t(
                  "Pin items you already own. Auto Select keeps pinned items and fills the other slots around them.",
                )}
              </li>
              <li>
                {t(
                  "Put the same items in the circle in game. Press Track ritual to start a countdown on the Tracker page.",
                )}
              </li>
            </ol>
          ),
        },
        {
          id: "item-hints",
          question: t("What are the recommended picks?"),
          keywords: "item hints suggestions",
          answer: (
            <p>
              {t(
                "Under the first empty slot, the calculator suggests up to three items that would help you reach your target. Choose one to add it to that slot.",
              )}
            </p>
          ),
        },
        {
          id: "prices",
          question: t("Where do the prices come from?"),
          keywords:
            "price flea 24h average lowest trader loyalty pvp pve season override level offers",
          answer: (
            <>
              <p>
                {t(
                  "Prices come from tarkov.dev and follow the game mode you pick, so PVP, PVE and Season each have their own prices.",
                )}
              </p>
              <p>
                {t(
                  "In Settings you can price items by the flea market's lowest offer or its 24-hour average, or switch to trader prices and set your loyalty level with each trader.",
                )}
              </p>
              <p>
                {t(
                  "Set your player level so Auto Select skips items you can't buy on the flea market yet. It can also skip items with fewer than 5 flea offers.",
                )}
              </p>
              <p>
                {t(
                  "Paid a different price? Type it into the price field on that slot, and the cost totals use your price.",
                )}
              </p>
            </>
          ),
        },
        {
          id: "item-warnings",
          question: t("Why does an item show a warning?"),
          keywords: "warning amber red pricing risk ammo uses",
          answer: (
            <>
              <p>
                {t(
                  "A warning above your slots means an item may not give the value shown:",
                )}
              </p>
              <ul className="list-disc space-y-1.5 pl-6">
                <li>
                  {t(
                    "Base values for weapons, armour and rigs aren't confirmed, so the timer may not match.",
                  )}
                </li>
                <li>
                  {t(
                    "The cheapest flea listing may be a partly used copy. A full one can cost a lot more.",
                  )}
                </li>
                <li>
                  {t(
                    "Price and base value shown are for a single round. A stack is worth more and costs more.",
                  )}
                </li>
              </ul>
            </>
          ),
        },
        {
          id: "hot-sacrifices",
          question: t("What are 'Hot Sacrifices'?"),
          keywords: "combo weapon tested",
          answer: (
            <p>
              {t(
                "Hot Sacrifices are item combos the community has tested to reach a target cheaply. They're on the calculator page: choose a combo to fill your slots with it. Combos below your current target are dimmed.",
              )}
            </p>
          ),
        },
        {
          id: "other-tools",
          question: t("What else can this site do?"),
          keywords: "ctrl k search lookup tracker base values stash scan share",
          answer: (
            <ul className="list-disc space-y-1.5 pl-6">
              <li>
                {t(
                  "Item Search (Ctrl+K) shows any item's base value, flea and trader prices, and the recipes it's part of.",
                )}
              </li>
              <li>
                <Link href="/base-values" className={linkClass}>
                  {t("Base Values")}
                </Link>
                <span className="block">
                  {t("Every item's base value next to its price.")}
                </span>
              </li>
              <li>
                <Link href="/tracker" className={linkClass}>
                  {t("Ritual Tracker")}
                </Link>
                <span className="block">
                  {t("Counts down your rituals and records what came back, in this browser.")}
                </span>
              </li>
              {ENABLE_STASH_SCAN && (
                <li>
                  <Link href="/scan" className={linkClass}>
                    {t("Stash Scan")}
                  </Link>
                  <span className="block">
                    {t("Reads a screenshot of your stash so Auto Select can use items you already own.")}
                  </span>
                </li>
              )}
              <li>
                {t(
                  "Share copies a code or an image card of your sacrifice. A friend can load the code with Load from Clipboard.",
                )}
              </li>
            </ul>
          ),
        },
      ],
    },
    {
      id: "items",
      title: t("Missing and excluded items"),
      entries: [
        {
          id: "categories",
          question: t("Why doesn't Auto Select use some categories?"),
          keywords: "excluded categories settings hidden search missing base value zero",
          answer: (
            <>
              <p>
                {t(
                  "Auto Select skips the categories turned off in Settings > Categories. Search still shows those items, so you can always add them yourself.",
                )}
              </p>
              <p>
                {t(
                  "By default it skips ammo, ammo containers, armour, armour plates, armoured equipment, chest rigs, keys, medical items, repair kits and weapons. To skip single items, use Settings > Excluded Items.",
                )}
              </p>
              <p>
                {t(
                  "Search also leaves out items with no base value, because they add nothing to the circle's total.",
                )}
              </p>
            </>
          ),
        },
        {
          id: "weapons-hidden",
          question: t("Why doesn't Auto Select use weapons?"),
          keywords: "weapon gun auto select",
          answer: (
            <>
              <p>
                {t(
                  "Weapons are off by default because their base value is hard to predict. The circle counts a weapon's attached parts, and the exact rules aren't public.",
                )}
              </p>
              <p>
                {t(
                  "Turn them on in Settings > Categories if you have spare weapons. For weapon sacrifices, prefer Hot Sacrifices and Recipes, which the community has tested.",
                )}
              </p>
            </>
          ),
        },
        {
          id: "weapon-base-values",
          question: t("Why do some weapons have such high Base Values?"),
          keywords: "weapon gun parts attachments",
          answer: (
            <p>
              {t(
                "A weapon's attached parts count toward its value, so a fully built weapon can be worth far more than its receiver alone. That's how tested weapon combos reach 400,000₽ cheaply.",
              )}
            </p>
          ),
        },
        {
          id: "incompatible",
          question: t("Why can't I use certain items in the ritual?"),
          keywords: "incompatible refused banned list",
          items: incompatibleItems,
          answer: (
            <>
              <p>
                {t(
                  "The calculator leaves these {count} items out of search and Auto Select. Most are items the circle won't accept as a normal sacrifice.",
                  { count: incompatibleItems.length },
                )}
              </p>
              <p>
                {t(
                  "A few still work in a special recipe, such as Labrys research notes. Check the Recipes page before you sell one.",
                )}
              </p>
              <div className="space-y-4 pt-2">
                {incompatibleGroups.map((group) => (
                  <div key={group.title}>
                    <h4 className="mb-2 text-xs font-semibold text-slate-300">
                      {t(group.title)}
                    </h4>
                    <ItemChips items={group.items} tone="red" />
                  </div>
                ))}
              </div>
            </>
          ),
        },
        {
          id: "6h-exclusions",
          question: t("Why are some items excluded from 6h rewards?"),
          keywords: "6h exclusions never returned ledx",
          items: ritual6hItems,
          answer: (
            <>
              <p>
                {t(
                  "You can sacrifice these items, but they never come back as a 6-hour reward. You can still get them from 14-hour rituals.",
                )}
              </p>
              <ItemChips items={visible6hItems} tone="sky" />
            </>
          ),
        },
      ],
    },
    {
      id: "tips",
      title: t("Tips"),
      entries: [
        {
          id: "optimization",
          question: t("How can I optimize my sacrifices?"),
          keywords: "tips cheap best value",
          answer: (
            <ul className="list-disc space-y-1.5 pl-6">
              <li>
                {t(
                  "Aim a little above 400,000₽. There is no evidence that more value raises the 6h chance.",
                )}
              </li>
              <li>
                {t(
                  "Go for 6h rituals while you still have quests or hideout modules that need items.",
                )}
              </li>
              <li>
                {t(
                  "Use what you already own: pin those items, and let Auto Select buy the rest.",
                )}
              </li>
              <li>
                {t(
                  "Read any warnings before you buy, and check weapon combos against Hot Sacrifices or Recipes.",
                )}
              </li>
            </ul>
          ),
        },
      ],
    },
  ];

  const visibleSections = sections
    .map((section) => ({
      ...section,
      entries: term
        ? section.entries.filter(
            (entry) =>
              matches(entry.question, term) ||
              (entry.keywords && matches(entry.keywords, term)) ||
              entry.items?.some((item) => matches(item, term)),
          )
        : section.entries,
    }))
    .filter((section) => section.entries.length > 0);

  // While searching, open every match so item lists are visible.
  const accordionValue = term
    ? visibleSections.flatMap((section) => section.entries.map((e) => e.id))
    : openIds;

  const openFromHash = useCallback(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    setSearchTerm("");
    if (!id.startsWith("topic-")) {
      setOpenIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    }
    // Wait for the answer to render before scrolling to it.
    setTimeout(
      () => document.getElementById(id)?.scrollIntoView({ block: "start" }),
      50,
    );
  }, []);

  useEffect(() => {
    const timer = setTimeout(openFromHash, 0);
    window.addEventListener("hashchange", openFromHash);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", openFromHash);
    };
  }, [openFromHash]);

  return (
    <div className="min-h-screen bg-my_bg_image bg-cover bg-fixed bg-no-repeat px-3 pb-20 pt-4 text-white sm:px-4 sm:pt-6">
      <div className="mx-auto w-full max-w-6xl rounded-xl border border-gray-800 bg-gray-900/80 px-4 py-8 shadow-2xl backdrop-blur-md sm:px-8 lg:py-12">
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {t("Help & FAQ")}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
              {t(
                "How the Cultist Circle decides your reward, and how to use the calculator to get there for less.",
              )}
            </p>
          </div>
          <div className="relative w-full lg:w-96">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              type="text"
              placeholder={t("Search questions and items")}
              aria-label={t("Search questions and items")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-11 border-white/10 bg-black/30 pl-9 pr-9"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-white"
                aria-label={t("Clear search")}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {!term && <RitualLadder t={t} />}

        <div className="mt-12 grid gap-10 lg:grid-cols-[12.5rem_minmax(0,1fr)]">
          <nav
            aria-label={t("FAQ topics")}
            className="hidden lg:block"
          >
            <ul className="sticky top-20 space-y-1 text-sm">
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#topic-${section.id}`}
                    className="block rounded-md px-2 py-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <AccordionPrimitive.Root
            type="multiple"
            value={accordionValue}
            onValueChange={(ids) => {
              if (!term) setOpenIds(ids);
            }}
            className="min-w-0 space-y-10"
          >
            {visibleSections.map((section) => (
              <section
                key={section.id}
                id={`topic-${section.id}`}
                aria-labelledby={`topic-${section.id}-title`}
                className="scroll-mt-24"
              >
                <h2
                  id={`topic-${section.id}-title`}
                  className="border-b border-white/10 pb-3 text-lg font-semibold text-white"
                >
                  {section.title}
                </h2>
                {section.entries.map((entry) => (
                  <FaqQuestion key={entry.id} entry={entry} />
                ))}
              </section>
            ))}

            {visibleSections.length === 0 && (
              <div className="rounded-lg border border-dashed border-white/10 p-8 text-center text-sm text-slate-400">
                <p>{t("Nothing matches \"{term}\".", { term: searchTerm.trim() })}</p>
                <p className="mt-1">
                  {t(
                    "Try an item name or a word like timer, amulet or weapons.",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="mt-4 rounded-md border border-white/10 px-3 py-1.5 text-slate-200 hover:bg-white/5"
                >
                  {t("Clear search")}
                </button>
              </div>
            )}
          </AccordionPrimitive.Root>
        </div>
      </div>
    </div>
  );
}
