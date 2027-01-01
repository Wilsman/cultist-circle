"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  ImagePlus,
  List,
  ListChecks,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ScanSearch,
  Settings2,
} from "lucide-react";
import { toast as sonnerToast } from "sonner";
import ItemSocket from "@/components/item-socket";
import { ModeThreshold } from "@/components/mode-threshold";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isItemNameExcluded } from "@/lib/excluded-item-names";
import { DEFAULT_EXCLUDED_ITEMS } from "@/config/excluded-items";
import { useLanguage } from "@/contexts/language-context";
import { useAppSettings } from "@/hooks/use-app-settings";
import { FleaClosedNotice } from "@/components/flea-closed-notice";
import { isFleaOpen } from "@/lib/game-mode";
import {
  onStoredValueChange,
  useLocalStorageNumber,
  useLocalStorageState,
} from "@/hooks/use-local-storage-state";
import { useItemsData } from "@/hooks/use-items-data";
import {
  SELECTED_ITEM_IDS_STORAGE_KEY,
  SELECTED_ITEM_SLOT_COUNT,
} from "@/lib/persisted-selected-items";
import {
  DEFAULT_SACRIFICE_SLOTS,
  MAX_SACRIFICE_SLOTS,
  MIN_SACRIFICE_SLOTS,
  SACRIFICE_SLOT_COUNT_KEY,
} from "@/lib/sacrifice-slots";
import { createFitChecker } from "@/lib/fit-items-in-box";
import {
  planSacrifice,
  planSacrificeThatFits,
  type SacrificePlan as Plan,
} from "@/lib/stash-scan/optimize";
import {
  avoidForNextCombo,
  comboKey,
  placeItems,
} from "@/lib/stash-scan/combos";
import {
  isMatchPreferences,
  MATCH_PREFERENCES_STORAGE_KEY,
  preferTradeableMatches,
  recordMatchCorrection,
  type MatchPreferences,
} from "@/lib/stash-scan/match-preferences";
import {
  prepareScreenshot,
  ScreenshotTooLargeError,
} from "@/lib/stash-scan/prepare-screenshot";
import {
  getBrowserScanner,
  UnreadableScreenshotError,
} from "@/lib/stash-scan/browser-scan";
import { findRepeatedCells } from "@/lib/stash-scan/overlaps";
import {
  cellNeedsReview,
  cellsWithSameReviewSuggestion,
  displayCells,
  groupOwnedItems,
  initialAssignments,
  splitCellRects,
  toOwnedItems,
  type CellAssignments,
  type CellKey,
  type DisplayCell,
  type PricingSettings,
  type SplitDirection,
} from "@/lib/stash-scan/owned-items";
import {
  SCAN_LIMITS,
  type DemoScanResponse,
  type ScanCell,
  type ScanErrorResponse,
  type ScanImageResult,
  type ScanResponse,
} from "@/lib/stash-scan/types";
import type { SimplifiedItem } from "@/types/SimplifiedItem";
import {
  buildInventoryFromGroups,
  type StashInventory,
} from "@/lib/stash-inventory";
import {
  withKeys,
  withoutKeys,
  type StashScanStore,
} from "@/hooks/use-stash-scan-store";
import { DetectedItems } from "./detected-items";
import { ReviewPanel } from "./review-panel";
import { SacrificePlan, type ComboSearch } from "./sacrifice-plan";
import { OverlayLegend, ScreenshotOverlay } from "./screenshot-overlay";
import { UploadZone, type QueuedImage } from "./upload-zone";
import { PageBackground } from "@/components/page-background";

interface ScanSession {
  /** `upload` is what was sent to the API, so re-matching uses the same pixels. */
  images: Array<{ id: string; url: string; upload?: Blob }>;
  results: ScanImageResult[];
}

/** One press of "Another combo". */
interface ComboStep {
  /** Items the combo after this step leaves out. */
  avoid: ReadonlySet<string>;
  /** The combo that was on screen. */
  skipped: Plan;
}
const NO_STEPS: ComboStep[] = [];

type DemoStatus = "loading" | "missing" | "error" | "ready";

/** Uploads at the same time; each screenshot is its own request. */
const UPLOAD_CONCURRENCY = 2;

const NO_GRID_ERROR =
  "No inventory slots were found in this screenshot. Upload an uncropped, full-resolution screenshot of your stash or a container. If it already is one, restart your browser and try again.";

const DISCORD_INVITE_URL = "https://discord.com/invite/3dFmr5qaJK";

/** Scan error, plus a Discord pointer when no grid was found. */
function ScanError({
  message,
  showDiscordHelp,
  t,
}: {
  message: string;
  showDiscordHelp: boolean;
  t: (key: string) => string;
}) {
  return (
    <div role="alert" className="space-y-1 text-sm text-red-300">
      <p>{message}</p>
      {showDiscordHelp && (
        <p className="text-slate-300">
          {t(
            "Still not working? Post this error message and the screenshot you used on our Discord so we can look into it.",
          )}{" "}
          <a
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
          >
            {t("Open Discord")}
          </a>
        </p>
      )}
    </div>
  );
}

interface ScanOutcome {
  image: QueuedImage;
  result?: ScanImageResult;
  /** What was actually uploaded, reused when re-matching split cells. */
  upload?: Blob;
  error?: string;
  /** Scanned fine, but shows no inventory; trying again won't help. */
  noGrid?: boolean;
}

/** Waits for a server that is busy or starting up before giving up on it. */
const MAX_SERVER_TRIES = 3;

async function postScan(form: FormData): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch("/api/stash-scan", {
      method: "POST",
      body: form,
    });
    if (response.status !== 503 || attempt >= MAX_SERVER_TRIES) return response;
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as ScanErrorResponse | null;
    if (body?.code !== "busy" && body?.code !== "warming-up") return response;
    await new Promise((resolve) =>
      setTimeout(resolve, (body.retryAfterSeconds ?? 10) * 1000),
    );
  }
}

/**
 * Scans screenshots in the browser where possible. Otherwise uploads them one
 * per request, so each stays under the host's request body limit. Results keep
 * the input order.
 */
async function scanEach(
  images: QueuedImage[],
  t: (key: string, vars?: Record<string, string | number>) => string,
  onProgress?: (done: number) => void,
): Promise<ScanOutcome[]> {
  const outcomes: ScanOutcome[] = images.map((image) => ({ image }));
  const scanner = await getBrowserScanner();
  let next = 0;
  let done = 0;
  const keep = (outcome: ScanOutcome, result: ScanImageResult | undefined) => {
    if (!result) outcome.error = t("The scan failed. Try again.");
    // No grid at all: a screenshot of something else, a crop without inventory
    // slots, or a browser that sent a broken image.
    else if (!result.cells.length) {
      outcome.error = t(NO_GRID_ERROR);
      outcome.noGrid = true;
    } else outcome.result = result;
  };
  /** False when the server should have a go at it instead. */
  const scanHere = async (outcome: ScanOutcome): Promise<boolean> => {
    if (!scanner) return false;
    try {
      keep(outcome, await scanner.scan(outcome.image.file));
      return true;
    } catch (error) {
      if (!(error instanceof UnreadableScreenshotError)) return false;
      outcome.error = t("The screenshot could not be read.");
      return true;
    }
  };
  const worker = async () => {
    while (next < images.length) {
      const outcome = outcomes[next++];
      try {
        if (await scanHere(outcome)) continue;
        const upload = await prepareScreenshot(outcome.image.file);
        outcome.upload = upload;
        const form = new FormData();
        form.append("images", upload, outcome.image.file.name);
        const response = await postScan(form);
        if (!response.ok) {
          const body = (await response
            .json()
            .catch(() => null)) as ScanErrorResponse | null;
          outcome.error =
            body?.error ??
            (response.status === 413
              ? t("The screenshot is too large to upload.")
              : t("The scan failed. Try again."));
          continue;
        }
        const {
          images: [result],
        } = (await response.json()) as ScanResponse;
        keep(outcome, result);
      } catch (error) {
        outcome.error =
          error instanceof ScreenshotTooLargeError
            ? t("The screenshot is too large to upload.")
            : error instanceof TypeError
              ? t(
                  "Could not reach the scanner. Check your connection and try again.",
                )
              : t("The screenshot could not be read.");
      } finally {
        onProgress?.(++done);
      }
    }
  };
  const concurrency = scanner?.concurrency ?? UPLOAD_CONCURRENCY;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, images.length) }, worker),
  );
  return outcomes;
}

function readExcludedNames(): Set<string> {
  const names = new Set(
    [...DEFAULT_EXCLUDED_ITEMS].map((name) => name.toLowerCase()),
  );
  try {
    const saved = localStorage.getItem("excludedItems");
    if (saved)
      for (const name of JSON.parse(saved) as string[])
        names.add(name.toLowerCase());
  } catch {
    // Fall back to the defaults.
  }
  return names;
}

interface StashScanProps {
  /** Show the bundled sample screenshot instead of the upload flow. */
  demo?: boolean;
  /** Files to queue for scanning on mount (e.g. from the stash strip). */
  initialFiles?: File[];
  /** Called with the reviewed stash to persist it for the calculator. */
  onCommitStash?: (inventory: StashInventory) => void;
  /** Lifted scan session; survives leaving /scan and coming back. */
  store?: StashScanStore;
}

export function StashScan({
  demo = false,
  initialFiles,
  onCommitStash,
  store,
}: StashScanProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const settings = useAppSettings();
  const { data: items } = useItemsData(settings.gameMode);

  const [localQueued, setLocalQueued] = useState<QueuedImage[]>([]);
  const [localSession, setLocalSession] = useState<ScanSession | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [noGridFailure, setNoGridFailure] = useState(false);

  const [localAssignments, setLocalAssignments] = useState<CellAssignments>({});
  // The user's include/exclude choices; everything else follows the defaults.
  const [localInclusion, setLocalInclusion] = useState<Record<string, boolean>>(
    {},
  );
  // Cells the user split into their separate slots, re-matched by the server.
  const [localSplits, setLocalSplits] = useState<Record<CellKey, ScanCell[]>>(
    {},
  );
  const [splitting, setSplitting] = useState<CellKey | null>(null);
  const [excludedNames, setExcludedNames] = useState(readExcludedNames);
  useEffect(
    () =>
      onStoredValueChange("excludedItems", () =>
        setExcludedNames(readExcludedNames()),
      ),
    [],
  );
  const [demoStatus, setDemoStatus] = useState<DemoStatus>("loading");
  const [demoRetry, setDemoRetry] = useState(0);

  // Lifted store when embedded in a session that outlives this component,
  // local state otherwise. Declared up front: effects below depend on these.
  const splits = store ? store.splits : localSplits;
  const setSplits = store ? store.setSplits : setLocalSplits;
  const queued = store ? store.queued : localQueued;
  const setQueued = store ? store.setQueued : setLocalQueued;
  const session = store ? store.session : localSession;
  const setSession = store ? store.setSession : setLocalSession;
  const assignments = store ? store.assignments : localAssignments;
  const setAssignments = store ? store.setAssignments : setLocalAssignments;
  const inclusion = store ? store.inclusion : localInclusion;
  const setInclusion = store ? store.setInclusion : setLocalInclusion;

  // Corrections the user made on earlier scans, keyed by the suggestion.
  const [matchPreferences, setMatchPreferences] =
    useLocalStorageState<MatchPreferences>(
      MATCH_PREFERENCES_STORAGE_KEY,
      {},
      {
        validate: isMatchPreferences,
      },
    );
  // Read when scan results arrive, so the scan callbacks keep their deps.
  const matchContext = useRef<{
    itemsById: ReadonlyMap<string, SimplifiedItem>;
    preferences: MatchPreferences;
  }>({ itemsById: new Map(), preferences: {} });
  const rankResults = useCallback(
    (images: ScanImageResult[]) =>
      preferTradeableMatches(images, matchContext.current.itemsById),
    [],
  );
  const assignmentsFor = useCallback(
    (cells: DisplayCell[]) =>
      initialAssignments(cells, matchContext.current.preferences),
    [],
  );

  // Object URLs outlive their images unless revoked. With a lifted store they
  // live (and are revoked) with the store instead of this component.
  const urls = useRef(new Set<string>());
  const trackUrl = useCallback(
    (url: string) => {
      if (store) store.trackUrl(url);
      else urls.current.add(url);
    },
    [store],
  );

  useEffect(() => {
    if (!demo) return;
    let cancelled = false;
    // Scanned at build time by scripts/build-stash-scan-index.ts. In dev the
    // JSON may not exist yet, so fall back to a live scan of the demo image.
    // Never in production: every demo visit would become a paid scan request.
    const loadDemo = async () => {
      try {
        const response = await fetch("/scan-demo/demo.json", {
          cache: "no-cache",
        });
        if (response.ok) {
          const body = (await response.json()) as DemoScanResponse;
          if (cancelled) return;
          if (body.available) {
            const results = rankResults(body.images);
            setSession({
              images: [{ id: "demo", url: body.imageUrl }],
              results,
            });
            setAssignments(assignmentsFor(displayCells(results, {})));
            setSplits({});
            setDemoStatus("ready");
            return;
          }
        } else if (response.status !== 404) {
          throw new Error(String(response.status));
        }
        if (cancelled) return;
        if (process.env.NODE_ENV !== "development") {
          setDemoStatus("missing");
          return;
        }
        // No pre-scanned JSON (common in dev): scan the bundled image live.
        const candidates = [
          "/scan-demo/demo.jpg",
          "/scan-demo/demo.png",
          "/scan-demo/demo.webp",
        ];
        let file: File | null = null;
        let fileName = "demo.jpg";
        for (const src of candidates) {
          try {
            const imageResponse = await fetch(src, { cache: "no-cache" });
            if (!imageResponse.ok) continue;
            const blob = await imageResponse.blob();
            fileName = src.split("/").pop() ?? fileName;
            file = new File([blob], fileName, {
              type: blob.type || "image/jpeg",
            });
            break;
          } catch {
            continue;
          }
        }
        if (!file) {
          if (!cancelled) setDemoStatus("missing");
          return;
        }
        const url = URL.createObjectURL(file);
        trackUrl(url);
        const outcomes = await scanEach([{ id: "demo-live", file, url }], t);
        if (cancelled) return;
        const scanned = outcomes[0]?.result;
        const first = scanned ? rankResults([scanned])[0] : undefined;
        const upload = outcomes[0]?.upload;
        if (!first) {
          if (!cancelled) setDemoStatus("error");
          return;
        }
        setSession({
          images: [{ id: "demo-live", url, upload }],
          results: [first],
        });
        setAssignments(assignmentsFor(displayCells([first], {})));
        setSplits({});
        setDemoStatus("ready");
      } catch {
        if (!cancelled) setDemoStatus("error");
      }
    };
    void loadDemo();
    return () => {
      cancelled = true;
    };
  }, [
    demo,
    demoRetry,
    t,
    trackUrl,
    setSession,
    setAssignments,
    setSplits,
    rankResults,
    assignmentsFor,
  ]);
  const [activeCell, setActiveCell] = useState<CellKey | null>(null);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  // Results first: checking matches is optional and never starts by itself.
  const [workspace, setWorkspace] = useState<"plan" | "review" | "items">(
    "plan",
  );
  // Where fixing a single item was started from.
  const [returnTo, setReturnTo] = useState<"plan" | "items">("plan");
  const [showOptions, setShowOptions] = useState(false);
  // Count items again when they show up in several screenshots.
  const [countRepeats, setCountRepeats] = useState(false);
  const [screenshotIndex, setScreenshotIndex] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [reviewTotal, setReviewTotal] = useState(0);
  // Cells the user has confirmed or corrected in the review flow.
  const [localReviewed, setLocalReviewed] = useState<ReadonlySet<CellKey>>(
    new Set(),
  );
  // Reviewed cells whose suggestion was accepted in bulk, not checked.
  const [localAccepted, setLocalAccepted] = useState<ReadonlySet<CellKey>>(
    new Set(),
  );
  const markReviewed = useCallback(
    (key: CellKey) => {
      if (store) store.markReviewed(key);
      else {
        setLocalReviewed((current) => withKeys(current, [key]));
        setLocalAccepted((current) => withoutKeys(current, [key]));
      }
    },
    [store],
  );
  const unmarkReviewed = useCallback(
    (keys: CellKey[]) => {
      if (store) store.unmarkReviewed(keys);
      else {
        setLocalReviewed((current) => withoutKeys(current, keys));
        setLocalAccepted((current) => withoutKeys(current, keys));
      }
    },
    [store],
  );
  const acceptSuggestions = useCallback(
    (keys: CellKey[]) => {
      if (store) store.acceptSuggestions(keys);
      else {
        setLocalReviewed((current) => withKeys(current, keys));
        setLocalAccepted((current) => withKeys(current, keys));
      }
    },
    [store],
  );
  const reviewed = store ? store.reviewed : localReviewed;
  const accepted = store ? store.accepted : localAccepted;
  const hasActiveCell = activeCell !== null;
  const hasSession = session !== null;
  // Keep the workspace anchored when changing views, not on every
  // confirmation. Only scroll when its top has gone off screen, so the page
  // header stays visible when the user hasn't scrolled down.
  useEffect(() => {
    const workspaceEl = document.getElementById("scan-workspace");
    if (!workspaceEl) return;
    const { top } = workspaceEl.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight)
      workspaceEl.scrollIntoView({ block: "start" });
  }, [workspace, hasActiveCell, hasSession]);
  const openCell = (key: CellKey, from: "plan" | "items") => {
    setReturnTo(from);
    setWorkspace("review");
    setReviewing(false);
    setActiveCell(key);
  };

  const [itemBonus, setItemBonus] = useState(0);
  // Shared with the calculator's slot count.
  const [slots, setSlots] = useLocalStorageNumber(
    SACRIFICE_SLOT_COUNT_KEY,
    DEFAULT_SACRIFICE_SLOTS,
    { min: MIN_SACRIFICE_SLOTS, max: MAX_SACRIFICE_SLOTS },
  );
  // Most people never touch these; show them once they matter.
  const optionsOpen =
    showOptions || itemBonus > 0 || slots !== DEFAULT_SACRIFICE_SLOTS;
  const changeSlots = (next: number) =>
    setSlots(
      Math.min(MAX_SACRIFICE_SLOTS, Math.max(MIN_SACRIFICE_SLOTS, next)),
    );

  const itemsById = useMemo(
    () => new Map<string, SimplifiedItem>(items.map((item) => [item.id, item])),
    [items],
  );
  useEffect(() => {
    matchContext.current = { itemsById, preferences: matchPreferences };
  }, [itemsById, matchPreferences]);

  useEffect(() => {
    const tracked = urls.current;
    return () => tracked.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  // Set when screenshots were added; failed ones wait for a retry instead.
  const autoScanRef = useRef(false);
  const addImages = useCallback(
    (files: File[]) => {
      setError(null);
      const supported = files.filter((file) =>
        (SCAN_LIMITS.acceptedTypes as readonly string[]).includes(file.type),
      );
      if (supported.length !== files.length) {
        sonnerToast.error(t("Unsupported screenshot format"), {
          description: t("Use PNG, JPEG or WebP screenshots."),
        });
      }
      const tooLarge = supported.filter(
        (file) => file.size > SCAN_LIMITS.maxSourceBytes,
      );
      if (tooLarge.length) {
        sonnerToast.error(t("Some screenshots are too large"), {
          description: t("Each image must be under {size} MB.", {
            size: Math.round(SCAN_LIMITS.maxSourceBytes / 1024 / 1024),
          }),
        });
      }
      const usable = supported.filter(
        (file) => file.size <= SCAN_LIMITS.maxSourceBytes,
      );
      if (!usable.length) return;
      setQueued((current) => {
        const room =
          SCAN_LIMITS.maxImages -
          (session?.images.length ?? 0) -
          current.length;
        if (room <= 0) {
          sonnerToast.error(t("Screenshot limit reached"), {
            description: t("Remove a screenshot or start a new scan."),
          });
          return current;
        }
        if (usable.length > room) {
          sonnerToast.warning(t("Some screenshots were not added"), {
            description: t("A scan holds up to {count} screenshots.", {
              count: SCAN_LIMITS.maxImages,
            }),
          });
        }
        const added = usable.slice(0, Math.max(0, room)).map((file) => {
          const url = URL.createObjectURL(file);
          trackUrl(url);
          return { id: `${file.name}-${file.size}-${url}`, file, url };
        });
        return [...current, ...added];
      });
      // Screenshots scan as soon as they are added.
      autoScanRef.current = true;
    },
    [t, session, trackUrl, setQueued],
  );

  const removeImage = useCallback(
    (id: string) => {
      setQueued((current) => current.filter((image) => image.id !== id));
    },
    [setQueued],
  );

  const initialFilesAdded = useRef(false);
  useEffect(() => {
    if (initialFilesAdded.current || !initialFiles?.length) return;
    initialFilesAdded.current = true;
    addImages(initialFiles);
  }, [initialFiles, addImages]);

  // Screenshots can be pasted or dropped anywhere, at any point of the scan.
  // Without this, a near miss makes the browser open the image and lose it all.
  useEffect(() => {
    if (demo) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      addImages(files);
    };
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      addImages(files);
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, [demo, addImages]);

  const scan = useCallback(async () => {
    if (!queued.length) return;
    setScanning(true);
    setError(null);
    setNoGridFailure(false);
    setProgress({ done: 0, total: queued.length });
    try {
      const outcomes = await scanEach(queued, t, (done) =>
        setProgress({ done, total: queued.length }),
      );
      const scanned = outcomes.filter((o) => o.result);
      const skipped = outcomes.filter((o) => o.noGrid);
      const failed = outcomes.filter((o) => o.error && !o.noGrid);
      // Only failures are worth a retry. Anything added meanwhile stays.
      const finished = new Set([...scanned, ...skipped].map((o) => o.image.id));
      setQueued((current) =>
        current.filter((image) => !finished.has(image.id)),
      );
      if (!scanned.length) {
        setNoGridFailure(!failed.length && skipped.length > 0);
        setError(
          (failed[0] ?? skipped[0])?.error ?? t("The scan failed. Try again."),
        );
        return;
      }
      if (skipped.length) {
        sonnerToast.info(
          t("{count} screenshots had no inventory in them and were skipped.", {
            count: skipped.length,
          }),
        );
      }
      if (failed.length) {
        sonnerToast.error(
          t("{count} screenshots could not be scanned", {
            count: failed.length,
          }),
          {
            description: failed
              .map((o) => `${o.image.file.name}: ${o.error}`)
              .join("\n"),
          },
        );
      }
      const results = rankResults(scanned.map((o) => o.result!));
      const scannedImages = scanned.map((o) => ({
        ...o.image,
        upload: o.upload,
      }));
      // With an existing session the new screenshots append to it.
      const allResults = [...(session?.results ?? []), ...results];
      setSession((prev: ScanSession | null) =>
        prev
          ? {
              images: [...prev.images, ...scannedImages],
              results: [...prev.results, ...results],
            }
          : { images: scannedImages, results },
      );
      setAssignments((current) =>
        session
          ? {
              ...current,
              ...assignmentsFor(
                displayCells(allResults, {}).filter(
                  (cell) => cell.imageIndex >= (session?.images.length ?? 0),
                ),
              ),
            }
          : assignmentsFor(displayCells(results, {})),
      );
      if (!session) {
        setInclusion({});
        setActiveCell(null);
        setSplits({});
        setWorkspace("plan");
      }
      // New scan contents mean the review counters start over.
      setReviewTotal(0);
      if (failed.length) {
        setError(
          t(
            "Some screenshots could not be scanned. Retry them or continue with the successful scans.",
          ),
        );
      }
    } finally {
      setScanning(false);
    }
  }, [
    queued,
    session,
    t,
    setSession,
    setAssignments,
    setInclusion,
    setQueued,
    setSplits,
    rankResults,
    assignmentsFor,
  ]);

  // New screenshots scan themselves once queued, also after a running scan.
  useEffect(() => {
    if (autoScanRef.current && queued.length > 0 && !scanning) {
      autoScanRef.current = false;
      void scan();
    }
  }, [queued, scanning, scan]);

  const results = useMemo(() => session?.results ?? [], [session]);
  // Scrolling shots overlap; items seen before don't count again.
  const repeats = useMemo(() => findRepeatedCells(results), [results]);
  const allCells = useMemo(
    () => displayCells(results, splits),
    [results, splits],
  );
  const cells = useMemo(
    () =>
      countRepeats || !repeats.size
        ? allCells
        : allCells.filter((cell) => !repeats.has(cell.key.split("#")[0])),
    [allCells, repeats, countRepeats],
  );
  const cellsByKey = useMemo(
    () => new Map(cells.map((cell) => [cell.key, cell] as const)),
    [cells],
  );
  // Confirming a match counts as reviewed, so the cell stops flagging.
  const unsureCells = useMemo(
    () =>
      new Set(
        cells
          .filter(
            (cell) =>
              !reviewed.has(cell.key) &&
              cellNeedsReview(cell, assignments[cell.key]),
          )
          .map((cell) => cell.key),
      ),
    [cells, assignments, reviewed],
  );
  const groups = useMemo(
    () =>
      groupOwnedItems(cells, assignments, itemsById).map((group) => ({
        ...group,
        // Sure copies first: the plan takes a group's cells from the front.
        cells: [
          ...group.cells.filter((key) => !unsureCells.has(key)),
          ...group.cells.filter((key) => unsureCells.has(key)),
        ],
        needsReview: group.cells.some((key) => unsureCells.has(key)),
        sureCount: group.cells.filter((key) => !unsureCells.has(key)).length,
      })),
    [cells, assignments, itemsById, unsureCells],
  );

  // Items the calculator excludes start unticked here too.
  const excluded = useMemo(
    () =>
      new Set(
        groups
          .filter((group) =>
            group.itemId in inclusion
              ? !inclusion[group.itemId]
              : !!group.item && isItemNameExcluded(group.item, excludedNames),
          )
          .map((group) => group.itemId),
      ),
    [groups, inclusion, excludedNames],
  );

  const pricing: PricingSettings = {
    priceMode: settings.priceMode,
    fleaPriceType: settings.fleaPriceType,
    itemBonus,
  };
  const owned = useMemo(
    () => toOwnedItems(groups, excluded, pricing),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, excluded, settings.priceMode, settings.fleaPriceType, itemBonus],
  );
  /** Owned items without the matches nobody has checked yet. */
  const sureOwned = useMemo(() => {
    const sure = groups
      .map((group) => ({
        ...group,
        cells: group.cells.filter((key) => !unsureCells.has(key)),
      }))
      .filter((group) => group.cells.length > 0);
    return toOwnedItems(sure, excluded, pricing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    groups,
    unsureCells,
    excluded,
    settings.priceMode,
    settings.fleaPriceType,
    itemBonus,
  ]);
  // Plan with items we are sure about; fall back to unsure ones only when the
  // threshold can't be reached without them.
  const planWithout = useMemo(() => {
    const fits = createFitChecker([]);
    const planFrom = (from: typeof owned, avoid?: ReadonlySet<string>) => {
      const usable = avoid ? from.filter((item) => !avoid.has(item.key)) : from;
      return (
        planSacrificeThatFits(usable, settings.threshold, slots, (keys) =>
          fits(keys.map((key) => itemsById.get(key))),
        ) ?? (avoid ? null : planSacrifice(usable, settings.threshold, slots))
      );
    };
    const source = planFrom(sureOwned) ? sureOwned : owned;
    return (avoid?: ReadonlySet<string>) => planFrom(source, avoid);
  }, [owned, sureOwned, settings.threshold, slots, itemsById]);
  // Combos the player skipped, as what each next one had to leave out. A new
  // goal starts again from the cheapest.
  const goal = JSON.stringify([
    settings.gameMode,
    settings.threshold,
    settings.priceMode,
    slots,
    itemBonus,
  ]);
  const [skipped, setSkipped] = useState<{ goal: string; steps: ComboStep[] }>({
    goal: "",
    steps: [],
  });
  const steps = skipped.goal === goal ? skipped.steps : NO_STEPS;
  const avoiding = steps.at(-1)?.avoid;
  const plan = useMemo(
    () => (avoiding && planWithout(avoiding)) || planWithout(),
    [avoiding, planWithout],
  );
  // What was pressed to get another combo, until that combo is on screen.
  const [finding, setFinding] = useState<ComboSearch | null>(null);
  /** Shows that it's working first: the search itself blocks the page. */
  const findCombo = (pressed: ComboSearch, search: () => void) => {
    if (finding) return;
    setFinding(pressed);
    requestAnimationFrame(() =>
      setTimeout(() => {
        search();
        setFinding(null);
      }),
    );
  };
  const showAnotherCombo = () => {
    if (!plan) return;
    const shown = [...steps.map((step) => step.skipped), plan];
    const avoid = avoidForNextCombo({
      seen: new Set(
        shown.flatMap(({ picks }) => picks.map((pick) => pick.key)),
      ),
      shown: new Set(shown.map(comboKey)),
      planWithout,
    });
    setSkipped({
      goal,
      steps: avoid ? [...steps, { avoid, skipped: plan }] : [],
    });
    if (!avoid)
      sonnerToast.info(
        steps.length
          ? t("That's every combo. Back to the cheapest one.")
          : t("That's the only combo in your stash."),
        { position: "bottom-center" },
      );
  };
  const keepItem = (itemId: string) => {
    setInclusion((current) => ({ ...current, [itemId]: false }));
    sonnerToast.success(
      t("Keeping {item}", { item: itemsById.get(itemId)?.name ?? itemId }),
      {
        // The cookie notice covers the usual corner.
        position: "bottom-center",
        action: {
          label: t("Undo"),
          onClick: () =>
            findCombo("another", () =>
              setInclusion((current) => ({ ...current, [itemId]: true })),
            ),
        },
      },
    );
  };
  const bestReachable = useMemo(() => {
    const units = owned
      .flatMap((o) =>
        Array.from({ length: Math.min(o.count, slots) }, () => o.baseValue),
      )
      .sort((a, b) => b - a);
    return units.slice(0, slots).reduce((sum, value) => sum + value, 0);
  }, [owned, slots]);

  const plannedCounts = useMemo(
    () =>
      new Map(
        (plan?.picks ?? []).map((pick) => [pick.key, pick.count] as const),
      ),
    [plan],
  );
  const placed = useMemo(
    () => (plan ? placeItems(plan, groups, cellsByKey, unsureCells) : []),
    [plan, groups, cellsByKey, unsureCells],
  );
  const plannedCells = useMemo(
    () => new Set(placed.map(({ cell }) => cell.key)),
    [placed],
  );
  const highlightedCells = useMemo(
    () => new Set(groups.find((g) => g.itemId === hoveredItem)?.cells ?? []),
    [groups, hoveredItem],
  );
  const unrecognisedCount = useMemo(
    () =>
      cells.filter(
        (cell) =>
          !cell.empty && !assignments[cell.key] && !reviewed.has(cell.key),
      ).length,
    [cells, assignments, reviewed],
  );

  // Cells needing attention, in scan order: unrecognised or a non-high
  // confidence best match (same rule as groupOwnedItems' needsReview).
  const attentionCells = useMemo(
    () =>
      cells
        .filter(
          (cell) =>
            !cell.empty &&
            !reviewed.has(cell.key) &&
            (!assignments[cell.key] || unsureCells.has(cell.key)),
        )
        .map((cell) => cell.key),
    [cells, assignments, reviewed, unsureCells],
  );
  const plannedAttentionCells = useMemo(
    () => attentionCells.filter((key) => plannedCells.has(key)),
    [attentionCells, plannedCells],
  );
  // Accepted in bulk isn't checked: the plan still offers a look at those.
  const uncheckedCells = useMemo(
    () => new Set([...unsureCells, ...accepted]),
    [unsureCells, accepted],
  );
  const acceptedCount = useMemo(
    () => cells.filter((cell) => !cell.empty && accepted.has(cell.key)).length,
    [cells, accepted],
  );
  const groupReviewCounts = useMemo(() => {
    const cellToGroup = new Map<CellKey, string>();
    for (const group of groups)
      for (const key of group.cells) cellToGroup.set(key, group.itemId);
    const counts = new Map<string, number>();
    for (const key of attentionCells) {
      const itemId = cellToGroup.get(key);
      if (itemId) counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
    }
    return counts;
  }, [groups, attentionCells]);
  const similarReviewCellKeys = activeCell
    ? cellsWithSameReviewSuggestion(
        cellsByKey.get(activeCell),
        cells,
        new Set(attentionCells),
      )
    : [];

  // New flags widen the review's denominator.
  if (attentionCells.length > reviewTotal)
    setReviewTotal(attentionCells.length);

  const reviewNeededMatches = () => {
    if (!attentionCells.length) return;
    if (attentionCells.length > reviewTotal)
      setReviewTotal(attentionCells.length);
    setWorkspace("review");
    setReviewing(true);
    setActiveCell(plannedAttentionCells[0] ?? attentionCells[0]);
  };

  const closeReview = () => {
    setActiveCell(null);
    setReviewing(false);
    setWorkspace(reviewing ? "plan" : returnTo);
  };

  const skipCell = () => {
    if (!reviewing || !activeCell) return;
    const index = attentionCells.indexOf(activeCell);
    const rest = attentionCells.filter((key) => key !== activeCell);
    if (!rest.length) {
      closeReview();
      return;
    }
    setActiveCell(rest[Math.max(index, 0) % rest.length]);
  };

  const handleAssign = (itemId: string | null, applyToSimilar = false) => {
    if (!activeCell) return;
    const targets = applyToSimilar
      ? [activeCell, ...similarReviewCellKeys]
      : [activeCell];
    const targetSet = new Set(targets);
    setAssignments((current) => {
      const next = { ...current };
      targets.forEach((key) => {
        next[key] = itemId;
      });
      return next;
    });
    targets.forEach(markReviewed);
    // Remember the choice so later scans start from it.
    setMatchPreferences((current) =>
      targets.reduce(
        (prefs, key) =>
          recordMatchCorrection(
            prefs,
            cellsByKey.get(key)?.matches[0]?.itemId,
            itemId,
          ),
        current,
      ),
    );
    if (!reviewing) {
      closeReview();
      return;
    }
    // Advance to the next remaining flagged cell, wrapping once to the start.
    const index = attentionCells.indexOf(activeCell);
    const afterActive = [
      ...attentionCells.slice(index + 1),
      ...attentionCells.slice(0, Math.max(index, 0)),
    ];
    const next = afterActive.find((key) => !targetSet.has(key));
    if (!next) {
      closeReview();
      sonnerToast.success(t("All matches checked"));
      return;
    }
    setActiveCell(next);
  };

  const loadIntoCalculator = () => {
    if (onCommitStash && session) {
      onCommitStash(
        buildInventoryFromGroups(
          groups,
          excluded,
          settings.gameMode,
          session.images.length,
        ),
      );
    }
    if (plan) {
      const ids = plan.picks.flatMap((pick) =>
        Array.from({ length: pick.count }, () => pick.key),
      );
      const slotsToFill = Array.from(
        { length: SELECTED_ITEM_SLOT_COUNT },
        (_, i) => ids[i] ?? null,
      );
      localStorage.setItem(
        SELECTED_ITEM_IDS_STORAGE_KEY,
        JSON.stringify(slotsToFill),
      );
    } else if (onCommitStash) {
      sonnerToast.warning(
        t("Stash saved, but it can't reach {threshold}", {
          threshold: `₽${settings.threshold.toLocaleString()}`,
        }),
        {
          description: t(
            "Untick kept items in the stash panel, lower the threshold, or add more screenshots.",
          ),
        },
      );
    } else {
      return;
    }
    router.push("/");
  };

  const reset = () => {
    setWorkspace("plan");
    setCountRepeats(false);
    setSkipped({ goal: "", steps: [] });
    setScreenshotIndex(0);
    if (store) store.reset();
    else {
      setSession(null);
      setAssignments({});
      setInclusion({});
      setQueued([]);
      setSplits({});
    }
    unmarkReviewed([...reviewed]);
    setActiveCell(null);
    setError(null);
    setReviewing(false);
    setReviewTotal(0);
  };

  const active = activeCell
    ? cells.find((cell) => cell.key === activeCell)
    : undefined;

  // Extra screenshots for the live session, scanned and appended on select.
  const addMoreInputRef = useRef<HTMLInputElement>(null);

  /** Puts a split cell back together and restores its original match. */
  const undoSplit = (parentKey: CellKey) => {
    const [imageIndex, cellIndex] = parentKey.split(":").map(Number);
    const original = session?.results[imageIndex]?.cells[cellIndex];
    setSplits((current) => {
      const next = { ...current };
      delete next[parentKey];
      return next;
    });
    setAssignments((current) => {
      const next = { ...current };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${parentKey}#`)) delete next[key];
      }
      const best = original?.matches[0];
      next[parentKey] =
        original && best && !original.empty && original.confidence !== "low"
          ? best.itemId
          : null;
      return next;
    });
    unmarkReviewed([
      parentKey,
      ...Object.keys(assignments).filter((key) =>
        key.startsWith(`${parentKey}#`),
      ),
    ]);
    setActiveCell(reviewing ? parentKey : null);
  };

  /**
   * Re-matches each slot of a cell that holds more than one item. The server
   * matches the given rectangles instead of detecting the grid again.
   */
  const splitCell = async (
    cell: DisplayCell,
    direction: SplitDirection,
    count: number,
  ) => {
    const image = session?.images[cell.imageIndex];
    const result = session?.results[cell.imageIndex];
    if (!image || !result) return;
    setSplitting(cell.key);
    try {
      const source = image.upload ?? (await (await fetch(image.url)).blob());
      const rects = splitCellRects(cell, direction, count);
      const scanner = await getBrowserScanner();
      let matched = await scanner?.scan(source, rects).catch(() => undefined);
      if (!matched) {
        const form = new FormData();
        const upload =
          image.upload ??
          (await prepareScreenshot(
            new File([source], "screenshot", { type: source.type }),
          ));
        form.append("images", upload, "screenshot");
        form.append("rects", JSON.stringify(rects));
        const response = await postScan(form);
        if (!response.ok) {
          const body = (await response
            .json()
            .catch(() => null)) as ScanErrorResponse | null;
          sonnerToast.error(t("Could not split this cell"), {
            description: body?.error ?? t("The scan failed. Try again."),
          });
          return;
        }
        matched = ((await response.json()) as ScanResponse).images[0];
      }
      if (!matched?.cells.length) return;
      setSplits((current) => ({ ...current, [cell.key]: matched.cells }));
      setAssignments((current) => {
        const next = { ...current };
        delete next[cell.key];
        matched.cells.forEach((part, slot) => {
          const best = part.matches[0];
          next[`${cell.key}#${slot}`] =
            best && !part.empty && part.confidence !== "low"
              ? best.itemId
              : null;
        });
        return next;
      });
      unmarkReviewed(
        matched.cells.map((_, slot) => `${cell.key}#${slot}` as CellKey),
      );
      if (reviewing) {
        // The review loop continues into the new slots.
        const first = matched.cells.findIndex((part) => !part.empty);
        setActiveCell(first >= 0 ? (`${cell.key}#${first}` as CellKey) : null);
      } else {
        setActiveCell(null);
      }
    } catch {
      sonnerToast.error(t("Could not split this cell"), {
        description: t(
          "Could not reach the scanner. Check your connection and try again.",
        ),
      });
    } finally {
      setSplitting(null);
    }
  };

  const totalItems = groups.reduce((sum, group) => sum + group.cells.length, 0);
  const view =
    workspace === "review" && !activeCell && !attentionCells.length
      ? "plan"
      : workspace;
  const visibleImageIndex =
    active?.imageIndex ??
    Math.min(screenshotIndex, Math.max(0, results.length - 1));

  return (
    <div className="isolate min-h-screen px-3 pb-20 pt-4 text-white sm:px-4">
      <PageBackground />
      <div className="mx-auto w-full max-w-6xl space-y-4 rounded-2xl border border-gray-800 bg-gray-900/90 p-3 shadow-2xl backdrop-blur-md sm:p-5">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            {demo ? t("Stash Scan demo") : t("Stash Scan")}
          </h1>
          <div className="flex items-center gap-1">
            {session && !demo ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={scanning}
                  onClick={() => addMoreInputRef.current?.click()}
                  className="text-slate-300"
                >
                  <ImagePlus className="mr-1.5 h-4 w-4" />
                  {t("Add screenshots")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={scanning}
                  onClick={reset}
                  className="text-slate-400"
                >
                  <RotateCcw className="mr-1.5 h-4 w-4" />
                  {t("New scan")}
                </Button>
                <input
                  ref={addMoreInputRef}
                  type="file"
                  accept={SCAN_LIMITS.acceptedTypes.join(",")}
                  multiple
                  hidden
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    event.target.value = "";
                    if (files.length) addImages(files);
                  }}
                />
              </>
            ) : (
              <Button
                asChild
                size="sm"
                variant="ghost"
                className="text-slate-300"
              >
                <Link href={demo ? "/scan" : "/scan/demo"}>
                  <Eye className="mr-1.5 h-4 w-4" />
                  {demo ? t("Scan your own screenshots") : t("See a demo")}
                </Link>
              </Button>
            )}
          </div>
        </header>

        <p className="flex items-center gap-1.5 text-[11px] text-amber-200/80">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {t("Limited trial")}
        </p>
        {!session && !isFleaOpen(settings.gameMode) && <FleaClosedNotice />}
        {/* Plan settings stay in view: they drive the plan on every tab. */}
        <div
          role="group"
          aria-label={t("Plan settings")}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/20 p-1.5"
        >
          <ModeThreshold
            mode={settings.gameMode}
            onModeChange={settings.setGameMode}
            threshold={settings.threshold}
            onThresholdChange={settings.setThreshold}
          />
          {!optionsOpen && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowOptions(true)}
              aria-label={t("More options")}
              title={t("More options")}
              className="h-9 w-9 rounded-full text-slate-400 hover:text-white"
            >
              <Settings2 className="h-4 w-4" />
            </Button>
          )}
          {/* Hidden, not unmounted: the socket reports the saved bonus. */}
          <div className={cn(!optionsOpen && "hidden")}>
            <ItemSocket onBonusChange={setItemBonus} />
          </div>
          <div
            className={cn(
              "flex items-center gap-1 rounded-full border border-slate-600/30 bg-slate-800/70 p-1",
              !optionsOpen && "hidden",
            )}
            role="group"
            aria-label={t("Sacrifice slots ({min} to {max})", {
              min: MIN_SACRIFICE_SLOTS,
              max: MAX_SACRIFICE_SLOTS,
            })}
            title={t("Sacrifice slots you can fill ({min}-{max})", {
              min: MIN_SACRIFICE_SLOTS,
              max: MAX_SACRIFICE_SLOTS,
            })}
          >
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-slate-300"
              onClick={() => changeSlots(slots - 1)}
              disabled={slots <= MIN_SACRIFICE_SLOTS}
              aria-label={t("Fewer slots")}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <span
              className="min-w-[4.5rem] text-center text-xs tabular-nums text-slate-300"
              aria-live="polite"
            >
              {t("{count} slots", { count: slots })}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-slate-300"
              onClick={() => changeSlots(slots + 1)}
              disabled={slots >= MAX_SACRIFICE_SLOTS}
              aria-label={t("More slots")}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {demo && demoStatus !== "ready" && (
          <section className="flex min-h-[12rem] flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-6 text-center">
            {demoStatus === "loading" ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
                <p className="text-sm text-slate-400">
                  {t("Scanning the sample screenshot...")}
                </p>
              </>
            ) : demoStatus === "missing" ? (
              <>
                <p className="max-w-md text-sm text-slate-400">
                  {t(
                    "The demo screenshot is missing from this build. You can still scan your own screenshots.",
                  )}
                </p>
                <Button
                  asChild
                  variant="outline"
                  className="border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white"
                >
                  <Link href="/scan">{t("Scan your own screenshots")}</Link>
                </Button>
              </>
            ) : (
              <>
                <p className="max-w-md text-sm text-slate-400">
                  {t("The demo could not be loaded. Try again in a moment.")}
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setDemoStatus("loading");
                    setDemoRetry((current) => current + 1);
                  }}
                  className="border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  {t("Try again")}
                </Button>
              </>
            )}
          </section>
        )}

        {!demo && !session && (
          <section className="space-y-3">
            <p className="text-sm text-slate-300">
              {t(
                "Take full-screen screenshots while you scroll, open your containers too, then drop them all in. Items that show up twice are counted once.",
              )}
            </p>
            <UploadZone
              // Dozens of full-size previews would be slow; show what's left.
              images={scanning ? [] : queued}
              onAdd={addImages}
              onRemove={removeImage}
            />
            {scanning && <ScanProgress {...progress} t={t} />}
            {error && (
              <ScanError
                message={error}
                showDiscordHelp={noGridFailure}
                t={t}
              />
            )}
            <div className="flex flex-col-reverse items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                {t(
                  "Screenshots are scanned on your computer. If your browser can't do that, they are processed on the server and not stored.",
                )}
              </p>
              {!scanning && queued.length > 0 && (
                <Button
                  onClick={scan}
                  className="w-full bg-cyan-400 font-semibold text-slate-950 hover:bg-cyan-300 sm:w-auto"
                >
                  <ScanSearch className="mr-2 h-4 w-4" />
                  {t("Retry failed screenshots")}
                </Button>
              )}
            </div>
          </section>
        )}

        {session && (
          <section
            id="scan-workspace"
            className="scroll-mt-20 space-y-3"
            aria-busy={scanning}
          >
            {scanning && <ScanProgress {...progress} t={t} />}
            {error && (
              <ScanError
                message={error}
                showDiscordHelp={noGridFailure}
                t={t}
              />
            )}
            {!scanning && queued.length > 0 && (
              <Button size="sm" variant="outline" onClick={scan}>
                {t("Retry failed screenshots")}
              </Button>
            )}
            {view === "plan" ? (
              <div className="rounded-2xl border border-white/10 bg-[#11161d]/95 p-3 sm:p-5">
                <SacrificePlan
                  plan={plan}
                  placed={placed}
                  images={session.images}
                  results={session.results}
                  threshold={settings.threshold}
                  slots={slots}
                  itemBonus={itemBonus}
                  itemsById={itemsById}
                  unchecked={uncheckedCells}
                  hasItems={owned.length > 0}
                  bestReachable={bestReachable}
                  busy={scanning}
                  onUse={loadIntoCalculator}
                  finding={finding}
                  onAnother={() => findCombo("another", showAnotherCombo)}
                  onPrevious={
                    steps.length
                      ? () =>
                          findCombo("previous", () =>
                            setSkipped({ goal, steps: steps.slice(0, -1) }),
                          )
                      : undefined
                  }
                  onKeep={(itemId, key) =>
                    findCombo(key, () => keepItem(itemId))
                  }
                  onCheck={(key) => openCell(key, "plan")}
                  onLowerThreshold={() => settings.setThreshold(bestReachable)}
                  onAddSlot={() => changeSlots(slots + 1)}
                />
              </div>
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  setWorkspace("plan");
                  setActiveCell(null);
                  setReviewing(false);
                }}
                className="text-slate-200"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                {t("Back to your combo")}
              </Button>
            )}
            {view === "plan" && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setWorkspace("items")}
                  className="text-slate-300"
                >
                  <List className="mr-2 h-4 w-4" />
                  {t("See all {count} items", { count: totalItems })}
                </Button>
                {attentionCells.length > 0 && (
                  <Button
                    variant="ghost"
                    onClick={reviewNeededMatches}
                    className="text-slate-300"
                  >
                    <ListChecks className="mr-2 h-4 w-4" />
                    {t("Check unsure items ({count})", {
                      count: attentionCells.length,
                    })}
                  </Button>
                )}
              </div>
            )}
            {view !== "plan" && (
              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
                {view === "review" && (
                  <div className="min-w-0">
                    <ReviewPanel
                      session={session}
                      cells={cells}
                      itemsById={itemsById}
                      items={items}
                      assignments={assignments}
                      reviewedCells={reviewed}
                      similarReviewCellCount={similarReviewCellKeys.length}
                      splitting={splitting !== null}
                      onSplit={(cell, direction, count) =>
                        void splitCell(cell, direction, count)
                      }
                      onUndoSplit={undoSplit}
                      activeCell={activeCell}
                      reviewing={reviewing}
                      remaining={attentionCells.length}
                      total={reviewTotal}
                      onStart={reviewNeededMatches}
                      onAssign={handleAssign}
                      onSkip={skipCell}
                      onExit={closeReview}
                      accepted={acceptedCount}
                      onAcceptAll={() => {
                        // Accept every flagged suggestion as is; tracked apart
                        // from cells the user checked one by one.
                        acceptSuggestions(attentionCells);
                        closeReview();
                      }}
                      onClose={closeReview}
                      commitLabel={t("Use this combo")}
                      onCommit={loadIntoCalculator}
                      canCommit={groups.length > 0}
                    />
                  </div>
                )}
                {view === "items" && (
                  <div className="min-w-0 space-y-3">
                    <p className="text-sm text-slate-300">
                      {t("Untick what you want to keep.")}
                    </p>
                    {repeats.size > 0 && (
                      <p className="text-xs text-slate-400">
                        {t(
                          "{count} items were in more than one screenshot and are counted once.",
                          { count: repeats.size },
                        )}{" "}
                        <button
                          type="button"
                          aria-pressed={countRepeats}
                          onClick={() => setCountRepeats((current) => !current)}
                          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
                        >
                          {countRepeats
                            ? t("Count them once")
                            : t("Count every copy")}
                        </button>
                      </p>
                    )}
                    <DetectedItems
                      groups={groups}
                      excluded={excluded}
                      plannedCounts={plannedCounts}
                      unrecognisedCount={unrecognisedCount}
                      pricing={pricing}
                      reviewCounts={groupReviewCounts}
                      onHover={setHoveredItem}
                      onToggle={(itemId, included) =>
                        setInclusion((current) => ({
                          ...current,
                          [itemId]: included,
                        }))
                      }
                      onToggleMany={(itemIds, included) =>
                        setInclusion((current) => ({
                          ...current,
                          ...Object.fromEntries(
                            itemIds.map((itemId) => [itemId, included]),
                          ),
                        }))
                      }
                      onReview={(itemId) => {
                        const group = groups.find((g) => g.itemId === itemId);
                        const target =
                          group?.cells.find((key) =>
                            attentionCells.includes(key),
                          ) ?? group?.cells[0];
                        if (target) openCell(target, "items");
                      }}
                      onShowUnrecognised={() => {
                        const cell = cells.find(
                          (c) =>
                            !c.empty &&
                            !assignments[c.key] &&
                            !reviewed.has(c.key),
                        );
                        if (cell) openCell(cell.key, "items");
                      }}
                    />
                  </div>
                )}
                <div className="min-w-0 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-slate-300">
                      {t("Screenshot")}
                    </h2>
                    {session.images.length > 1 && (
                      <select
                        aria-label={t("Choose screenshot")}
                        value={visibleImageIndex}
                        onChange={(event) => {
                          setActiveCell(null);
                          setReviewing(false);
                          setScreenshotIndex(Number(event.target.value));
                        }}
                        className="rounded border border-white/10 bg-slate-900 p-1 text-xs text-slate-200"
                      >
                        {session.images.map((image, index) => (
                          <option key={image.id} value={index}>
                            {t("Screenshot {number}", { number: index + 1 })}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="mx-auto max-w-xl">
                    <ScreenshotOverlay
                      url={session.images[visibleImageIndex].url}
                      result={session.results[visibleImageIndex]}
                      cells={allCells.filter(
                        (cell) => cell.imageIndex === visibleImageIndex,
                      )}
                      repeatedCells={countRepeats ? undefined : repeats}
                      assignments={assignments}
                      plannedCells={plannedCells}
                      highlightedCells={highlightedCells}
                      activeCell={activeCell}
                      onSelectCell={(key) =>
                        openCell(
                          key,
                          workspace === "items" ? "items" : returnTo,
                        )
                      }
                      emphasiseAttention={reviewing}
                      reviewedCells={reviewed}
                      acceptedCells={accepted}
                      itemsById={itemsById}
                    />
                  </div>
                  <OverlayLegend
                    showIgnored
                    showRepeated={!countRepeats && repeats.size > 0}
                  />
                </div>
              </div>
            )}
          </section>
        )}
        <details className="border-t border-white/5 pt-3 text-xs text-slate-500">
          <summary className="cursor-pointer hover:text-slate-300">
            {t("Screenshot tips & credits")}
          </summary>
          <p className="mt-2">
            {t(
              "Open a stash or container full-screen for the shot. Cropped or resized images often find no grid.",
            )}
          </p>
          <StashScanCredits className="mt-2" />
        </details>
      </div>
    </div>
  );
}

/** Progress of a running scan, one step per screenshot. */
function ScanProgress({
  done,
  total,
  t,
}: {
  done: number;
  total: number;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  return (
    <div className="space-y-1.5">
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-cyan-300"
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("Scanning {done} of {total}...", {
          done: Math.min(done + 1, total),
          total,
        })}
      </p>
      <div
        className="h-1.5 overflow-hidden rounded bg-white/10"
        role="progressbar"
        aria-label={t("Scan progress")}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <div
          className="h-full bg-cyan-300 transition-all"
          style={{ width: `${total ? (done / total) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}

/** Attribution for the scanner, shown in the intro or below the results. */
function StashScanCredits({ className }: { className?: string }) {
  const { t } = useLanguage();
  return (
    <p className={cn("text-xs leading-relaxed text-slate-400", className)}>
      {t("Stash Scan contributed by")}{" "}
      <a
        className="inline-flex items-center gap-1.5 align-middle text-cyan-300 underline hover:text-cyan-200"
        href="https://github.com/Oxylad"
        target="_blank"
        rel="noopener noreferrer"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Use GitHub's CDN directly instead of Vercel image optimization. */}
        <img
          src="https://avatars.githubusercontent.com/u/76744208?s=64&v=4"
          alt=""
          width={16}
          height={16}
          className="h-4 w-4 shrink-0 rounded-full border border-cyan-300/30 object-cover"
        />
        Oxylad
      </a>
      . {t("Custom item matching inspired by")}{" "}
      <a
        className="text-cyan-300 underline hover:text-cyan-200"
        href="https://github.com/RatScanner/RatEye"
        target="_blank"
        rel="noopener noreferrer"
      >
        RatScanner&apos;s RatEye
      </a>
      .
    </p>
  );
}
