"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CheckCircle2,
  Copy,
  Loader2,
  Pencil,
  RefreshCw,
  Repeat,
  SkipForward,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmuletField, amuletLabel } from "./amulet-field";
import { BuildDiagram } from "./build-diagram";
import { ItemPicture } from "./item-picture";
import { k, MODE_LABELS, TONE } from "./labels";
import { LAB_WIDTH } from "./lab-nav";
import { MinimumExplained, MinimumTable } from "./minimums";
import { LabOverview } from "./overview";
import { DiscordLogin, SignedInAs } from "./lab-user";
import {
  GunList,
  HowItWorks,
  RepeatList,
  TestSent,
  WantedList,
} from "./public-test";
import { LabResearch } from "./research";
import { TheoryResults, TimerMeaning } from "./theories";
import { OtherTestForm, type OtherTest } from "./other-test-form";
import {
  EMPTY_PREFS,
  fetchLab,
  LAB_ENDPOINT,
  labMode,
  loadPrefs,
  savePrefs,
  type ApiBody,
  type Prefs,
  type SharedTest,
} from "./lab-data";
import {
  checkAccount,
  logOut,
  refreshAccount,
  useAccount,
} from "@/hooks/use-account";
import { onStoredValueChange } from "@/hooks/use-local-storage-state";
import {
  fetchItemCatalog,
  fetchMinimalTarkovData,
  type MinimalItem,
} from "@/hooks/use-tarkov-api";
import {
  MAX_HIDEOUT_SKILL,
  TIMERS,
  TIMER_RANGES,
  solve,
  type LabTest,
  type Subject,
  type TestPlan,
  type Timer,
} from "@/lib/base-value-lab";
import {
  bestGunOffer,
  buildFillerOptions,
  cheapestOffer,
  gunVersion,
  type SiteFiller,
} from "@/lib/base-value-site";
import { FLEA_UNLOCK_LEVEL } from "@/config/flea-level-requirements";
import {
  compareTheories,
  pickTest,
  testChoices,
  type Catalog,
} from "@/lib/base-value-rule";
import { buildSteps, type BuildSteps } from "@/lib/base-value-build";
import { repeatRequests } from "@/lib/base-value-review";
import { wantedRequests } from "@/lib/base-value-wanted";
import {
  baseValueTestSchema,
  testReference,
  type BaseValueTestSubmission,
} from "@/lib/base-value-submission";
import {
  isGameModeAvailable,
  toTarkovJsonGameMode,
  type GameMode,
} from "@/lib/game-mode";

// Order of the game mode buttons.
const PLAYED_MODES: readonly GameMode[] = ["pve", "pvp", "season"];

async function copyName(name: string) {
  try {
    await navigator.clipboard.writeText(name);
    toast.success(`Copied "${name}"`);
  } catch {
    toast.error("Could not copy. Select the name by hand.");
  }
}

const rub = (n: number) => `${Math.round(n).toLocaleString("en-US")} ₽`;
const timerLabel = (t: Timer) =>
  t === "6h"
    ? "6h (400k+)"
    : `${t} (${k(TIMER_RANGES[t][0])}–${k(TIMER_RANGES[t][1])})`;

/** What a test card needs, whether suggested or a repeat of an old test. */
interface CardTest {
  subject: Subject;
  /** What the test is for, without hinting at the timer we expect. */
  why: string;
  plan: Pick<TestPlan, "qty" | "fillerCost"> & {
    fillers: (TestPlan["fillers"][number] & { source?: string })[];
  };
}

/** Name plus version, e.g. "HK MP5 (Navy 3 Round Burst) [Stripped]". */
function subjectLabel(subject?: Subject) {
  if (!subject) return "Unknown item";
  const version = gunVersion(subject);
  return version ? `${version.name} [${version.tag}]` : subject.name;
}

function describeTest(test: LabTest, subjects: Map<string, Subject>) {
  const parts = test.entries.map(
    (e) => `${e.qty}× ${subjectLabel(subjects.get(e.subjectId))}`,
  );
  for (const f of test.fillers) parts.push(`${f.qty}× ${f.name}`);
  if (test.amuletLevel) parts.push(amuletLabel(test.amuletLevel));
  return parts.join(" + ");
}

export function BaseValueLab({
  view,
}: {
  view: "overview" | "test" | "results" | "research";
}) {
  const [acceptsPredictions, setAcceptsPredictions] = useState(false);
  const [gameVersion, setGameVersion] = useState("");
  const [prefs, setPrefs] = useState<Prefs>(EMPTY_PREFS);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tests, setTests] = useState<SharedTest[]>([]);
  const [items, setItems] = useState<Partial<Record<GameMode, MinimalItem[]>>>(
    {},
  );
  // Slot data for the nested rule. Empty when it fails to load.
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  // The gun picked from the list. Otherwise the most useful one shows.
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Items swapped out on the gun on screen. Never saved, so one gun's swaps
  // can't use up the items for every other gun.
  const [swapped, setSwapped] = useState<{
    subjectId: string;
    items: string[];
  } | null>(null);
  const [timer, setTimer] = useState<Timer | null>(null);
  const [notes, setNotes] = useState("");
  const [amuletLevel, setAmuletLevel] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  // The reference of a public test that was just saved.
  const [sent, setSent] = useState<string | null>(null);
  // The wanted setup or earlier test someone chose to run.
  const [repeatId, setRepeatId] = useState<string | null>(null);
  // On phones the list and the send button sit far below what they change.
  const mainPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (repeatId || sent) mainPanel.current?.scrollIntoView();
  }, [repeatId, sent]);
  // All optional, so they start folded into one line above the test.
  const [prefsFolded, setPrefsFolded] = useState(true);

  // localStorage only exists in the browser, so read it after hydration.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefs(loadPrefs());
    // Set when a login started from a repeat.
    setRepeatId(new URLSearchParams(window.location.search).get("repeat"));
  }, []);
  const updatePrefs = (next: Partial<Prefs>) =>
    setPrefs((current) => {
      const merged = { ...current, ...next };
      savePrefs(merged);
      return merged;
    });

  const load = useCallback(async () => {
    try {
      const lab = await fetchLab();
      setAcceptsPredictions(lab.acceptsPredictions);
      setSubjects(lab.subjects);
      setTests(lab.tests);
    } catch {
      setLoadError("Could not load the lab. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    // State is only set after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const { user, checked } = useAccount();
  useEffect(() => {
    if (view === "test") void checkAccount();
  }, [view]);
  // Everyone else's tests wait for review before they count.
  const isTrusted = Boolean(user?.trusted);
  const played = prefs.played;
  const mode = useMemo(() => labMode(subjects, played), [subjects, played]);
  // Filler prices follow the mode the tester plays.
  const priceMode: GameMode = played ?? mode;
  useEffect(() => {
    if (view !== "test" || items[priceMode]) return;
    let cancelled = false;
    fetchMinimalTarkovData(toTarkovJsonGameMode(priceMode), "en")
      .then((list) => {
        if (!cancelled)
          setItems((current) => ({ ...current, [priceMode]: list }));
      })
      .catch(() => {
        if (!cancelled)
          toast.error("Could not load item prices. Suggestions use none.");
        if (!cancelled)
          setItems((current) => ({ ...current, [priceMode]: [] }));
      });
    return () => {
      cancelled = true;
    };
  }, [items, priceMode, view]);
  useEffect(() => {
    if (catalog) return;
    let cancelled = false;
    fetchItemCatalog(toTarkovJsonGameMode(priceMode))
      .catch(() => new Map())
      .then((c) => {
        if (!cancelled) setCatalog(c);
      });
    return () => {
      cancelled = true;
    };
  }, [catalog, priceMode]);
  const modeSubjects = useMemo(
    () => subjects.filter((s) => s.mode === mode),
    [subjects, mode],
  );
  const modeTests = useMemo(
    () => tests.filter((t) => t.mode === mode),
    [tests, mode],
  );
  const subjectById = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );
  const results = useMemo(
    () =>
      solve(
        modeSubjects,
        modeTests.filter((t) => !t.excluded),
      ),
    [modeSubjects, modeTests],
  );
  const theories = useMemo(
    () => compareTheories(modeSubjects, results, catalog ?? new Map()),
    [modeSubjects, results, catalog],
  );
  const itemById = useMemo(
    () => new Map((items[priceMode] ?? []).map((it) => [it.id, it])),
    [items, priceMode],
  );
  const playerLevel = prefs.level === "" ? undefined : Number(prefs.level);
  // The main calculator saves the trader levels here, on the same site.
  const [traderLevels, setTraderLevels] = useState<
    Record<string, number> | undefined
  >();
  useEffect(() => {
    const read = () => {
      try {
        const saved = localStorage.getItem("traderLevels");
        if (saved) setTraderLevels(JSON.parse(saved));
      } catch {
        // No saved levels: every trader offer stays allowed.
      }
    };
    read();
    return onStoredValueChange("traderLevels", read);
  }, []);
  const fillers = useMemo(
    () =>
      buildFillerOptions(items[priceMode] ?? [], undefined, {
        playerLevel,
        traderLevels,
      }),
    [items, priceMode, playerLevel, traderLevels],
  );
  /** Where to buy the gun itself, and for how much. */
  const gunOffer = useCallback(
    (s: Subject) => {
      const it = s.itemId ? itemById.get(s.itemId) : undefined;
      return (it && bestGunOffer(it, { playerLevel, traderLevels })) || null;
    },
    [itemById, playerLevel, traderLevels],
  );
  const wanted = useMemo(
    () => wantedRequests(modeSubjects, modeTests),
    [modeSubjects, modeTests],
  );
  // Guns with a wanted setup are asked for by that setup instead.
  const pickable = useMemo(() => {
    const asked = new Set(wanted.map((w) => w.subject.id));
    return modeSubjects.filter(
      (s) => s.kind.startsWith("weapon") && !asked.has(s.id),
    );
  }, [modeSubjects, wanted]);
  const pickArgs = useMemo(
    () =>
      items[priceMode] && catalog
        ? {
            subjects: pickable,
            results,
            fillers,
            skip,
            catalog,
            copyCost: (s: Subject) => gunOffer(s)?.cost || 50_000,
          }
        : null,
    [items, priceMode, catalog, pickable, results, fillers, skip, gunOffer],
  );
  // One test per gun, cheapest first, for the tester to choose from.
  const choices = useMemo(
    () => (pickArgs ? testChoices(pickArgs) : []),
    [pickArgs],
  );
  const best = useMemo(
    () => (pickArgs ? pickTest(pickArgs) : null),
    [pickArgs],
  );
  const currentId =
    chosenId && choices.some((c) => c.pick.subject.id === chosenId)
      ? chosenId
      : best?.subject.id;
  const swapsHere = swapped && swapped.subjectId === currentId ? swapped : null;
  // The same gun with the swapped items left out, or null when none fit.
  const swappedPick = useMemo(() => {
    if (!pickArgs || !swapsHere) return null;
    const subject = pickArgs.subjects.find((s) => s.id === swapsHere.subjectId);
    if (!subject) return null;
    const pick = pickTest({
      ...pickArgs,
      subjects: [subject],
      fillers: buildFillerOptions(items[priceMode] ?? [], undefined, {
        playerLevel,
        traderLevels,
        blocked: new Set(swapsHere.items),
      }),
    });
    return pick?.subject.id === subject.id ? pick : null;
  }, [pickArgs, swapsHere, items, priceMode, playerLevel, traderLevels]);
  const next = swapsHere
    ? swappedPick
    : (choices.find((c) => c.pick.subject.id === currentId)?.pick ?? best);

  const repeats = useMemo(
    () => repeatRequests(modeSubjects, modeTests),
    [modeSubjects, modeTests],
  );
  // The most needed setup shows first, until the tester picks or skips. One
  // they already ran needs someone else.
  const setupId =
    repeatId ??
    (chosenId
      ? null
      : wanted.find(
          (w) =>
            !skip.has(w.test.id) &&
            !w.people.some(
              (name) => name === user?.username || name === user?.displayName,
            ),
        )?.test.id) ??
    null;
  // These use the exact items asked for, at today's values and prices.
  const repeat = useMemo((): CardTest | null => {
    const asked = wanted.find((r) => r.test.id === setupId);
    const request = asked ?? repeats.find((r) => r.test.id === setupId);
    if (!request) return null;
    const plan = request.test.fillers.map((f) => {
      const item = f.itemId ? itemById.get(f.itemId) : undefined;
      const offer = item && cheapestOffer(item, { playerLevel, traderLevels });
      return {
        ...f,
        baseValue: item ? Math.round(item.basePrice) : f.baseValue,
        owned: false,
        cost: offer?.cost ?? 0,
        source: offer?.source,
      };
    });
    return {
      subject: request.subject,
      why:
        asked?.why ??
        "Checks an earlier result. We need someone else to run the same thing.",
      plan: {
        qty: request.test.entries[0].qty,
        fillers: plan,
        fillerCost: plan.reduce((sum, f) => sum + f.cost * f.qty, 0),
      },
    };
  }, [wanted, repeats, setupId, itemById, playerLevel, traderLevels]);
  const card = useMemo(
    (): CardTest | null =>
      repeat ??
      (next && { ...next, why: "Narrows down what this gun is worth." }),
    [repeat, next],
  );
  // A custom build has no picture of its own, so show the default gun.
  const pictureId = useMemo(() => {
    const subject = card?.subject;
    if (!subject?.build) return subject?.itemId;
    const name = `${subject.name.split(" + ")[0]} Default`;
    return (
      items[priceMode]?.find((item) => item.name === name)?.id ?? subject.itemId
    );
  }, [card, items, priceMode]);

  const steps = useMemo(
    () => (card && catalog ? buildSteps(card.subject, catalog) : null),
    [card, catalog],
  );

  // A new suggestion starts with nothing picked.
  const planKey = repeat
    ? `repeat:${setupId}`
    : next
      ? `${next.subject.id}:${next.plan.qty}:${next.plan.fillerTotal}`
      : "";
  /** Shows another gun, with all its items back. */
  const chooseGun = (id: string | null) => {
    setChosenId(id);
    setSwapped(null);
  };
  const [shownPlan, setShownPlan] = useState(planKey);
  if (shownPlan !== planKey) {
    setShownPlan(planKey);
    setTimer(null);
    setNotes("");
    setAmuletLevel(null);
  }

  const typedSkill =
    prefs.skill.trim() === "" ? undefined : Number(prefs.skill);
  const hideoutLevel =
    typedSkill !== undefined && typedSkill <= MAX_HIDEOUT_SKILL
      ? typedSkill
      : undefined;

  /** Sends a test to the shared lab. Resolves true once it is saved. */
  async function submit(test: {
    entries: { subjectId: string; qty: number }[];
    fillers: {
      itemId?: string;
      name: string;
      baseValue: number;
      qty: number;
    }[];
    timer: Timer;
    prediction?: BaseValueTestSubmission["prediction"];
    notes: string;
    amuletLevel?: number;
    /** Guns in `entries` to add to the lab. */
    newSubjects?: Subject[];
    /** The wanted or repeated setup this is a result for. */
    setup?: string | null;
  }): Promise<boolean> {
    if (sending) return false;
    const { setup } = test;
    const { amuletLevel } = test;
    // The level picked with the amulet is the one this test was run at.
    const skill = amuletLevel ?? typedSkill;
    const parsed = baseValueTestSchema.safeParse({
      testId: crypto.randomUUID(),
      mode,
      entries: test.entries,
      fillers: test.fillers.map(({ itemId, name, baseValue, qty }) => ({
        ...(itemId ? { itemId } : {}),
        name,
        baseValue,
        qty,
      })),
      timer: test.timer,
      ...(test.newSubjects ? { newSubjects: test.newSubjects } : {}),
      ...(acceptsPredictions && gameVersion.trim() ? { gameVersion } : {}),
      ...(acceptsPredictions && test.prediction
        ? { prediction: test.prediction }
        : {}),
      ...(skill !== undefined ? { hideoutSkill: skill } : {}),
      ...(amuletLevel ? { amuletLevel } : {}),
      ...(prefs.played ? { playedMode: prefs.played } : {}),
      ...(test.notes.trim() ? { notes: test.notes.trim() } : {}),
    });
    if (!parsed.success) {
      toast.error(
        skill !== undefined && !(skill >= 0 && skill <= MAX_HIDEOUT_SKILL)
          ? `Hideout Management must be 0–${MAX_HIDEOUT_SKILL}.`
          : parsed.error.issues.some((issue) => issue.path[0] === "gameVersion")
            ? "Use the numeric game version, e.g. 1.0.1, or leave it blank."
            : "That test could not be sent.",
      );
      return false;
    }
    setSending(true);
    try {
      const response = await fetch(LAB_ENDPOINT, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body = (await response.json().catch(() => null)) as ApiBody | null;
      if (response.status === 429)
        throw new Error(
          "Too many results at once. Wait a minute and try again.",
        );
      // The login may have run out, so show the button again.
      if (response.status === 401) void refreshAccount();
      if (!response.ok || !body?.success)
        throw new Error(body?.error ?? "Could not save your result.");
      const saved = body.data as SharedTest & { status?: string };
      setRepeatId(null);
      // Offer the next one, not the setup they just ran.
      if (setup) setSkip((current) => new Set(current).add(setup));
      if (saved.status === "pending") {
        // Waiting for review, so it must not change the results shown here.
        setSent(testReference(saved.id));
        setSkip((current) => new Set(current).add(test.entries[0].subjectId));
        return true;
      }
      const { newSubjects } = test;
      if (newSubjects) setSubjects((current) => [...current, ...newSubjects]);
      // Same as loading it: a test with an amulet never counts.
      setTests((current) => [
        ...current,
        amuletLevel ? { ...saved, excluded: true } : saved,
      ]);
      toast.success(
        amuletLevel
          ? "Thanks! Saved, but not counted because of the amulet."
          : "Thanks! Result saved.",
      );
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save your result.",
      );
      return false;
    } finally {
      setSending(false);
    }
  }

  function send() {
    if (!card || !timer) return;
    const row = theories.rows.find((r) => r.subject.id === card.subject.id);
    void submit({
      prediction: row && {
        api: row.subject.apiBaseValue ?? null,
        nested: row.nested,
        flat: row.flat,
      },
      entries: [{ subjectId: card.subject.id, qty: card.plan.qty }],
      fillers: card.plan.fillers,
      timer,
      notes,
      ...(amuletLevel ? { amuletLevel } : {}),
      setup: repeat ? setupId : null,
    });
  }

  const sendOther = (test: OtherTest) => submit(test);

  const sender: ReactNode = user ? (
    <SignedInAs
      user={user}
      onLogOut={async () => {
        if (!(await logOut()))
          toast.error("Could not log you out. Please try again.");
      }}
    />
  ) : null;

  const prefsSummary = [
    isTrusted ? "Trusted tester" : null,
    prefs.played ? `Plays ${MODE_LABELS[prefs.played]}` : "Game mode not set",
    prefs.skill ? `Hideout Management ${prefs.skill}` : null,
    prefs.level ? `level ${prefs.level}` : null,
    gameVersion.trim() ? `version ${gameVersion.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const recent = useMemo(
    () =>
      [...modeTests]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 8),
    [modeTests],
  );

  return (
    <main
      className={
        view === "overview"
          ? "w-full text-gray-100"
          : `${LAB_WIDTH} py-8 text-gray-100`
      }
    >
      {(view === "results" || view === "research") && catalog?.size === 0 && (
        <p role="status" className="mb-4 text-sm text-amber-300">
          Item data unavailable. Nested predictions are missing, not failed
          tests.
        </p>
      )}

      {view !== "test" ? null : prefsFolded ? (
        <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gray-700 bg-gray-900/70 px-4 py-2 text-sm text-gray-300">
          <span className="min-w-0 flex-1">
            <span className="text-gray-400">Your details (optional): </span>
            {prefsSummary}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setPrefsFolded(false)}
          >
            <Pencil className="mr-1 h-4 w-4" /> Edit
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-6 grid gap-3 rounded-xl border border-gray-700 bg-gray-900/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <fieldset className="space-y-1">
              <legend className="text-xs text-gray-400">
                Game mode you play (optional)
              </legend>
              <div className="flex gap-2">
                {PLAYED_MODES.map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant={m === prefs.played ? "default" : "outline"}
                    aria-pressed={m === prefs.played}
                    disabled={!isGameModeAvailable(m)}
                    onClick={() => {
                      updatePrefs({ played: m === prefs.played ? null : m });
                      setSkip(new Set());
                      chooseGun(null);
                    }}
                  >
                    {MODE_LABELS[m]}
                  </Button>
                ))}
              </div>
            </fieldset>
            <label className="space-y-1 text-xs text-gray-400">
              Hideout Management level (optional)
              <Input
                value={prefs.skill}
                inputMode="numeric"
                onChange={(e) =>
                  updatePrefs({
                    skill: e.target.value.replace(/\D/g, "").slice(0, 2),
                  })
                }
                placeholder={`0–${MAX_HIDEOUT_SKILL}`}
              />
            </label>
            <label className="space-y-1 text-xs text-gray-400">
              Your player level (optional)
              <Input
                value={prefs.level}
                inputMode="numeric"
                onChange={(e) =>
                  updatePrefs({
                    level: e.target.value.replace(/\D/g, "").slice(0, 2),
                  })
                }
                placeholder={`Flea opens at level ${FLEA_UNLOCK_LEVEL}`}
              />
            </label>
            {acceptsPredictions && (
              <label className="space-y-1 text-xs text-gray-400">
                Game version (optional)
                <Input
                  value={gameVersion}
                  maxLength={32}
                  placeholder="e.g. 1.0.1"
                  onChange={(event) => setGameVersion(event.target.value)}
                />
              </label>
            )}
            <div className="sm:col-span-2 lg:col-span-4">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPrefsFolded(true)}
              >
                Done
              </Button>
            </div>
          </div>
        </>
      )}

      {loadError && view !== "overview" && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-3 text-sm text-amber-200"
        >
          {loadError}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setLoading(true);
              setLoadError(null);
              void load();
            }}
          >
            <RefreshCw className="mr-1 h-4 w-4" /> Retry
          </Button>
        </div>
      )}

      {view === "test" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:items-start">
          {/* First on phones: it says what to screenshot before starting. */}
          {checked && !isTrusted && !sent && (
            <div className="lg:col-start-2">
              <HowItWorks loggedIn={Boolean(user)} />
            </div>
          )}
          <div
            ref={mainPanel}
            className="min-w-0 scroll-mt-16 sm:scroll-mt-32 lg:col-start-1 lg:row-span-2 lg:row-start-1"
          >
            {sent ? (
              <TestSent
                reference={sent}
                onCopy={copyName}
                onAnother={() => setSent(null)}
              />
            ) : loading || !items[priceMode] || !catalog ? (
              <p
                role="status"
                className="flex items-center gap-2 text-sm text-gray-400"
              >
                <Loader2 className="h-4 w-4 animate-spin" /> Working out the
                next test…
              </p>
            ) : !card && swapsHere ? (
              <div className="space-y-3 rounded-xl border border-gray-700 bg-gray-900/70 p-6 text-center">
                <p>
                  No other items work for{" "}
                  {subjectLabel(subjectById.get(swapsHere.subjectId))}.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={() => setSwapped(null)}>
                    Bring back the swapped items ({swapsHere.items.length})
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSkip((current) =>
                        new Set(current).add(swapsHere.subjectId),
                      );
                      chooseGun(null);
                    }}
                  >
                    <SkipForward className="mr-1 h-4 w-4" /> Can’t do this one,
                    next gun
                  </Button>
                </div>
              </div>
            ) : !card ? (
              <div className="space-y-3 rounded-xl border border-gray-700 bg-gray-900/70 p-6 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
                <p>
                  {skip.size > 0
                    ? "Nothing left that you can test with the items you can get."
                    : "Nothing left to test right now. Thank you!"}
                </p>
                {skip.size > 0 && (
                  <Button variant="outline" onClick={() => setSkip(new Set())}>
                    Show the guns I skipped ({skip.size})
                  </Button>
                )}
              </div>
            ) : (
              <TestCard
                key={planKey}
                next={card}
                // A custom build is put together by hand, so it has no price.
                gunOffer={card.subject.build ? null : gunOffer(card.subject)}
                pictureId={pictureId}
                steps={steps}
                fillers={fillers}
                sender={sender}
                login={
                  user ? null : checked ? (
                    <DiscordLogin repeatId={setupId} />
                  ) : (
                    <p role="status" className="text-sm text-gray-400">
                      Checking your login…
                    </p>
                  )
                }
                onSwap={
                  // A repeat only helps with the same items as before.
                  repeat
                    ? undefined
                    : (itemId) =>
                        setSwapped({
                          subjectId: card.subject.id,
                          items: [...(swapsHere?.items ?? []), itemId],
                        })
                }
                timer={timer}
                onTimer={setTimer}
                notes={notes}
                onNotes={setNotes}
                amulet={
                  <AmuletField
                    level={amuletLevel}
                    startLevel={hideoutLevel}
                    onChange={setAmuletLevel}
                  />
                }
                sending={sending}
                onSend={send}
                onSkip={() => {
                  if (repeat && setupId) {
                    setSkip((current) => new Set(current).add(setupId));
                    return setRepeatId(null);
                  }
                  setSkip((current) => new Set(current).add(card.subject.id));
                  chooseGun(null);
                }}
              />
            )}
            {user && !sent && !loading && items[priceMode] && (
              <OtherTestForm
                subjects={modeSubjects}
                items={items[priceMode]}
                sending={sending}
                sender={sender}
                hideoutLevel={hideoutLevel}
                builder={
                  // Only their tests may add a gun to the lab.
                  isTrusted && catalog?.size ? { catalog, mode } : undefined
                }
                onSubmit={sendOther}
              />
            )}
          </div>
          <aside className="space-y-6 lg:col-start-2">
            {/* Would hint at the expected answer, so only for trusted testers. */}
            {isTrusted && next && !repeat && (
              <section className="space-y-3 rounded-xl border border-gray-700 bg-gray-900/70 p-5">
                <h2 className="font-medium">Each timer means</h2>
                <TimerMeaning next={next} />
              </section>
            )}
            {(["gun", "check"] as const).map((kind) => (
              <WantedList
                key={kind}
                kind={kind}
                requests={wanted}
                chosen={setupId}
                onChoose={(id) => {
                  setSent(null);
                  setRepeatId(id);
                }}
              />
            ))}
            {!sent && (
              <GunList
                choices={choices.map(({ pick }) => {
                  const offer = pick.subject.build
                    ? null
                    : gunOffer(pick.subject);
                  return {
                    subject: pick.subject,
                    qty: pick.plan.qty,
                    total: offer
                      ? offer.cost * pick.plan.qty + pick.plan.fillerCost
                      : null,
                    extraCost: pick.plan.fillerCost,
                  };
                })}
                chosen={repeat ? undefined : currentId}
                onChoose={(id) => {
                  setRepeatId(null);
                  chooseGun(id);
                  mainPanel.current?.scrollIntoView();
                }}
              />
            )}
            <RepeatList
              requests={repeats}
              chosen={setupId}
              onChoose={(id) => {
                setSent(null);
                setRepeatId(id);
              }}
            />
          </aside>
        </div>
      ) : view === "overview" ? (
        <LabOverview
          theories={loading || !catalog ? null : theories}
          subjects={modeSubjects}
          tests={modeTests}
        />
      ) : loadError ? null : loading || !catalog ? (
        <p role="status">Loading measurements...</p>
      ) : view === "research" ? (
        <LabResearch theories={theories} tests={modeTests} />
      ) : (
        <div className="space-y-10">
          <section className="space-y-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-gray-100">
                What each gun is safely worth
              </h2>
              <p className="mt-1 text-sm text-gray-400">
                The calculator only uses these minimums, never our guesses. They
                are for the gun exactly as sold, with every factory part on,
                unloaded and at 100% durability.
              </p>
            </div>
            <MinimumTable subjects={modeSubjects} tests={modeTests} />
            <details className="text-sm text-gray-300">
              <summary className="cursor-pointer text-gray-400 hover:text-gray-100">
                How we work out a safe minimum
              </summary>
              <div className="mt-2 max-w-3xl">
                <MinimumExplained />
              </div>
            </details>
          </section>

          <TheoryResults
            theories={theories}
            tests={modeTests}
            describe={(test) => describeTest(test, subjectById)}
          />

          <section className="space-y-2">
            <h2 className="text-lg font-medium text-gray-100">Latest tests</h2>
            <ul className="divide-y divide-gray-800 rounded-xl border border-gray-800 text-sm">
              {recent.map((t) => (
                <li
                  key={t.id}
                  className={`flex gap-3 p-3 ${t.excluded ? "opacity-50" : ""}`}
                >
                  <span className="w-12 shrink-0 font-semibold text-amber-300">
                    {t.timer}
                  </span>
                  <span className="min-w-0 flex-1">
                    {describeTest(t, subjectById)}
                    <span className="block text-xs text-gray-500">
                      {t.source === "contributor"
                        ? t.contributor || "Someone"
                        : "Owner"}{" "}
                      · {new Date(t.createdAt).toLocaleDateString()}
                      {t.excluded ? " · not counted" : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}

/** The gun's full name in the game, without "Default" or the build's parts. */
const inGameName = (subject: Subject) =>
  subject.name.split(" + ")[0].replace(/ Default$/, "");

function TestCard({
  next,
  gunOffer,
  pictureId,
  steps,
  fillers,
  sender,
  login,
  onSwap,
  timer,
  onTimer,
  notes,
  onNotes,
  amulet,
  sending,
  onSend,
  onSkip,
}: {
  next: CardTest;
  /** Where to buy the gun, when it can be bought as it is. */
  gunOffer: { cost: number; source: string } | null;
  /** The item whose picture shows what the main one looks like. */
  pictureId?: string;
  /** How to put a custom build together, when the item data says. */
  steps: BuildSteps | null;
  fillers: SiteFiller[];
  /** Who is sending it. */
  sender?: ReactNode;
  /** Shown in place of the timers until the tester can send. */
  login: ReactNode;
  /** Drops an item the tester can't get; the plan picks another. */
  onSwap?: (itemId: string) => void;
  timer: Timer | null;
  onTimer: (t: Timer) => void;
  notes: string;
  onNotes: (v: string) => void;
  /** Asks whether an amulet was used. */
  amulet: ReactNode;
  sending: boolean;
  onSend: () => void;
  onSkip: () => void;
}) {
  const { subject, plan } = next;
  const version = gunVersion(subject);
  const sourceOf = (itemId?: string) =>
    fillers.find((f) => f.itemId === itemId)?.source;
  return (
    <div className="space-y-5 rounded-xl border border-amber-400/30 bg-gray-900/70 p-5">
      <div>
        <h2 className="font-medium">
          Put exactly these in the circle, nothing else
        </h2>
        <p className="mt-1 text-sm text-gray-400">{next.why}</p>
        <p className="mt-1 text-sm text-gray-400">
          Don’t use a Sacred Amulet. It adds a bonus and changes the timer.
        </p>
      </div>
      <ul className="space-y-2">
        <li
          className={`rounded-lg p-3 ${version ? `border-2 ${TONE[version.tone]}` : "bg-gray-800/70"}`}
        >
          <div className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-end sm:gap-6">
            {/* A build's picture would only show the gun without its parts. */}
            {!subject.build && (
              <ItemPicture
                itemId={pictureId}
                className="h-24 w-full shrink-0 sm:h-28 sm:w-56 lg:w-44 xl:w-72"
              />
            )}
            <div className="min-w-0 flex-1">
              {version && (
                <span
                  className={`mb-2 inline-block rounded-md border px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${TONE[version.tone]}`}
                >
                  {version.tag} gun
                </span>
              )}
              <div className="flex items-center gap-3">
                <span className="min-w-0 text-gray-100">
                  <span className="font-semibold">{plan.qty}×</span>{" "}
                  {version?.name ?? subject.name}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  aria-label={`Copy name of ${version?.name ?? subject.name}`}
                  title="Copy the name to paste into the in-game search"
                  onClick={() => copyName(inGameName(subject))}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              {gunOffer && (
                <span className="mt-1 block text-xs text-gray-400">
                  {gunOffer.source} · about {rub(gunOffer.cost)}
                  {plan.qty > 1 ? " each" : ""}
                </span>
              )}
              {version && (
                <span className="mt-1 block text-sm font-medium">
                  {steps?.factory
                    ? `The default gun plus ${steps.addCount === 1 ? "1 part" : `these ${steps.addCount} parts`}. Don’t add or remove anything else.`
                    : version.instruction}
                </span>
              )}
              {gunOffer?.source === "Flea" && version && (
                <span className="mt-1 block text-sm font-medium text-amber-300">
                  Players sell this one, so parts can be missing. Check the list
                  before you buy.
                </span>
              )}
              {version && (
                <span className="mt-1 block text-sm font-medium text-amber-300">
                  Unload it first: no rounds in the magazine or the chamber.
                </span>
              )}
              {subject.durability !== undefined && (
                <span className="mt-1 block text-xs text-gray-400">
                  {subject.durability}% durability
                </span>
              )}
            </div>
          </div>
          {steps && (
            <BuildDiagram
              gun={version?.gun ?? subject.name}
              pictureId={pictureId}
              steps={steps}
              onCopy={copyName}
            />
          )}
          {!steps && version?.partsLabel && (
            <div className="mt-2 rounded-md bg-gray-950/50 p-2">
              <p className="text-xs font-semibold uppercase tracking-wide">
                {version.partsLabel}
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm text-gray-200">
                {version.parts.map((p, i) => (
                  <li key={`${p.name}-${i}`}>
                    {p.count > 1 ? `${p.count}× ` : ""}
                    {p.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
        {plan.fillers.map((f) => (
          <li
            key={f.itemId ?? f.name}
            className="rounded-lg bg-gray-800/70 p-3"
          >
            <div className="flex flex-wrap items-center gap-3">
              <ItemPicture
                itemId={f.itemId}
                className="h-14 w-14 shrink-0 rounded-md bg-gray-950/50 p-1"
              />
              <div className="min-w-40 flex-1">
                <span className="font-semibold">{f.qty}×</span> {f.name}
                <span className="block text-xs text-gray-400">
                  {f.cost > 0
                    ? `${f.source ?? sourceOf(f.itemId) ?? "Buy"} · about ${rub(f.cost)} each`
                    : "No price found"}
                </span>
              </div>
              <div className="ml-auto flex shrink-0 gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Copy name of ${f.name}`}
                  title="Copy the name to paste into the in-game search"
                  onClick={() => copyName(f.name)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                {onSwap && f.itemId && !f.owned && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    title="Can't get this one? Suggest a different item"
                    onClick={() => onSwap(f.itemId!)}
                  >
                    <Repeat className="mr-1 h-4 w-4" /> Swap
                  </Button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {gunOffer ? (
        <p className="text-xs text-gray-500">
          Everything costs about{" "}
          {rub(gunOffer.cost * plan.qty + plan.fillerCost)} in total.
        </p>
      ) : (
        plan.fillerCost > 0 && (
          <p className="text-xs text-gray-500">
            Extra items cost about {rub(plan.fillerCost)} in total.
          </p>
        )
      )}

      {login ?? (
        <>
          <fieldset className="space-y-2">
            <legend className="mb-2 font-medium">
              What timer did you get?
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIMERS.map((t) => (
                <Button
                  key={t}
                  type="button"
                  variant={timer === t ? "default" : "outline"}
                  aria-pressed={timer === t}
                  onClick={() => onTimer(t)}
                  className="h-auto flex-col py-2"
                >
                  <span className="text-base font-semibold">{t}</span>
                  <span className="text-[11px] opacity-70">
                    {timerLabel(t).replace(/^\S+ /, "")}
                  </span>
                </Button>
              ))}
            </div>
          </fieldset>

          {amulet}

          <Input
            value={notes}
            maxLength={300}
            onChange={(e) => onNotes(e.target.value)}
            placeholder="Anything odd? (optional)"
          />

          {sender}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        {!login && (
          <Button onClick={onSend} disabled={!timer || sending}>
            {sending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Send result
          </Button>
        )}
        <Button variant="ghost" onClick={onSkip} disabled={sending}>
          <SkipForward className="mr-1 h-4 w-4" />{" "}
          {onSwap ? "Can’t do this one, next gun" : "Can’t do this one"}
        </Button>
      </div>
    </div>
  );
}
