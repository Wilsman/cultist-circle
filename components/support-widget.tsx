/* eslint-disable @next/next/no-img-element */
"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { SiKofi } from "@icons-pack/react-simple-icons";
import { ChevronUp, Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";

const linkClass =
  "flex min-h-14 min-w-0 items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#09111b]/50 px-2 text-sm font-semibold text-slate-100 transition-colors hover:border-[#74E2F6]/50 hover:bg-[#74E2F6]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#74E2F6]";

const HIDE_KEY = "cultist_support_hidden_until";
const HIDE_DURATION = 24 * 60 * 60 * 1000;
const HIDE_CHANGE_EVENT = "cultist:support-visibility-change";
let fallbackHiddenUntil = 0;

function getHiddenUntil() {
  let stored = 0;
  try {
    stored = Number(window.localStorage.getItem(HIDE_KEY));
  } catch {
    // Storage can be unavailable; the current page still honors dismissal.
  }
  const now = Date.now();
  const validUntil = (until: number) =>
    Number.isFinite(until) && until > now && until <= now + HIDE_DURATION
      ? until
      : 0;
  return Math.max(validUntil(stored), validUntil(fallbackHiddenUntil));
}

function subscribeToVisibility(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(timer);
    const until = getHiddenUntil();
    if (until) timer = setTimeout(refresh, Math.max(1, until - Date.now()));
    onChange();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === HIDE_KEY || event.key === null) refresh();
  };

  window.addEventListener(HIDE_CHANGE_EVENT, refresh);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  refresh();
  return () => {
    clearTimeout(timer);
    window.removeEventListener(HIDE_CHANGE_EVENT, refresh);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

function hideSupport() {
  const until = Date.now() + HIDE_DURATION;
  try {
    window.localStorage.setItem(HIDE_KEY, String(until));
    fallbackHiddenUntil = 0;
  } catch {
    fallbackHiddenUntil = until;
  }
  window.dispatchEvent(new Event(HIDE_CHANGE_EVENT));
}

export function SupportWidget() {
  const hidden = useSyncExternalStore(
    subscribeToVisibility,
    () => getHiddenUntil() > 0,
    () => true,
  );
  // Unmount the interactive disclosure on dismissal, so reappearance is closed.
  return hidden ? null : <SupportDisclosure />;
}

function SupportDisclosure() {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointerType = useRef<string | null>(null);
  const keyboardInteraction = useRef(false);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const dismissOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (rootRef.current?.contains(document.activeElement)) {
        triggerRef.current?.focus();
      }
      setIsOpen(false);
    };

    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      data-support-widget
      className="pointer-events-none fixed bottom-4 left-4 z-50 flex w-[352px] max-w-[calc(100vw-6.5rem)] flex-col-reverse sm:max-w-[calc(100vw-2rem)] min-[1840px]:left-[calc((100%_-_80rem)/2_-_5.5rem)] min-[1840px]:-translate-x-1/2 [--radius:0.5rem]"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setIsOpen(true);
      }}
      onPointerDown={(event) => {
        pointerType.current = event.pointerType;
        keyboardInteraction.current = false;
      }}
      onKeyDown={() => {
        pointerType.current = null;
        keyboardInteraction.current = true;
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse") return;
        // Preserve keyboard focus while navigating the disclosure. Mouse
        // focus alone must not pin a hover-only panel.
        if (rootRef.current?.contains(document.activeElement)) {
          if (keyboardInteraction.current) return;
          triggerRef.current?.focus();
        }
        setIsOpen(false);
      }}
      onBlur={(event) => {
        // Clicking the panel's own text blurs with no relatedTarget. Outside
        // presses are already handled by the pointerdown listener.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) {
          setIsOpen(false);
        }
      }}
    >
      {/* Keep pointer geometry rectangular and independent of the animated
          surface. Expand the hit area immediately so hovering a rounded edge
          or moving quickly toward a donation link cannot restart the animation. */}
      <div
        aria-hidden="true"
        className={`pointer-events-auto absolute bottom-0 left-0 ${
          isOpen
            ? "h-full w-full"
            : "h-12 w-36 min-[1840px]:left-1/2 min-[1840px]:-translate-x-1/2"
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 left-0 border shadow-xl transition-[width,height,border-radius,background-color,border-color] duration-200 [transition-timing-function:cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none min-[1840px]:left-1/2 min-[1840px]:-translate-x-1/2 ${
          isOpen
            ? "h-full w-full rounded-xl border-[#74E2F6]/35 bg-[#19303c]"
            : "h-12 w-36 rounded-[24px] border-[#74E2F6]/60 bg-[#142631]"
        }`}
      />
      <Button
        ref={triggerRef}
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={(event) => {
          // Desktop pointer interaction is hover-only. A tap or keyboard
          // activation still toggles the disclosure.
          if (event.detail > 0 && pointerType.current === "mouse") return;
          if (event.detail === 0) keyboardInteraction.current = true;
          setIsOpen((open) => !open);
        }}
        className={`pointer-events-auto relative z-10 flex h-12 w-36 shrink-0 justify-center self-start rounded-[24px] border-0 bg-transparent px-3 py-2 text-[#74E2F6] shadow-none hover:bg-transparent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#74E2F6] transition-transform duration-200 [transition-timing-function:cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none ${isOpen ? "translate-x-0 max-[359px]:w-28 max-[359px]:px-2" : "min-[1840px]:translate-x-[104px]"}`}
      >
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <Heart
            className="h-4 w-4 shrink-0 fill-[#74E2F6]/15 text-[#74E2F6]"
            aria-hidden
          />
          <span className="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere] text-[13px] font-semibold leading-tight max-[359px]:text-xs">
            {t("Support")}
          </span>
          <ChevronUp
            className={`ml-auto h-4 w-4 shrink-0 text-[#74E2F6]/80 transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
            aria-hidden
          />
        </span>
      </Button>

      {/* One expanding surface keeps the pointer path continuous. The trigger
          stays first in keyboard order even though it sits below the links. */}
      <div
        id={panelId}
        inert={!isOpen}
        aria-hidden={!isOpen}
        className={`relative z-10 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none ${
          isOpen
            ? "pointer-events-auto translate-y-0 opacity-100 delay-75 motion-reduce:delay-0"
            : "pointer-events-none translate-y-2 opacity-0"
        }`}
      >
        <div className="p-3 pb-2">
          <p className="px-1 pb-2 text-center text-xs leading-relaxed text-slate-300">
            {t("Help keep Cultist Circle running.")}
          </p>
          <div className="grid grid-cols-2 gap-2 max-[359px]:grid-cols-1">
            <a
              href="https://ko-fi.com/wilsman77"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("Support via Ko-fi")}
              className={linkClass}
            >
              <SiKofi className="h-7 w-7 shrink-0 text-[#00b9fe]" aria-hidden />
              <span>Ko-fi</span>
            </a>
            <a
              href="https://www.buymeacoffee.com/wilsman77"
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              <img
                src="https://cdn.buymeacoffee.com/buttons/v2/default-blue.png"
                alt={t("Buy Me a Coffee")}
                width="140"
                height="32"
                className="h-auto w-full max-w-[140px] rounded"
              />
            </a>
          </div>
        </div>
        <div className="border-t border-[#74E2F6]/20" aria-hidden="true" />
      </div>
      <button
        type="button"
        inert={!isOpen}
        aria-hidden={!isOpen}
        onClick={hideSupport}
        className={`absolute bottom-0 right-2 z-10 flex h-12 max-w-[calc(100%-9.5rem)] max-[359px]:max-w-[calc(100%-7.5rem)] items-center justify-center rounded-md px-1 text-center text-xs leading-tight text-slate-300 underline-offset-4 transition-[opacity,color] duration-150 hover:text-[#74E2F6] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#74E2F6] motion-reduce:transition-none ${
          isOpen
            ? "pointer-events-auto opacity-100 delay-75 motion-reduce:delay-0"
            : "pointer-events-none opacity-0"
        }`}
      >
        {t("Hide for 24 hours")}
      </button>
    </div>
  );
}
