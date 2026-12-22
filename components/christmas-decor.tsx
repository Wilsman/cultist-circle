"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  buildSnowSheets,
  CRYSTAL_ANGLES,
  CRYSTAL_ARM,
  DRIFT_EDGE,
  DRIFT_HEIGHT,
  FESTIVE_BULBS,
  LIGHTS_WIRE_PATH,
  LIGHTS_WIRE_SAG,
  LIGHTS_WIRE_WIDTH,
  panelSnow,
  SNOWFLAKES,
  TITLE_GLINTS,
  TITLE_SNOW_PATH,
  TITLE_SNOW_VIEWBOX,
} from "@/lib/christmas";
import { attachFestivePointer, SHEET_PARALLAX } from "@/lib/festive-pointer";
import { useChristmasDecor } from "@/hooks/use-christmas-decor";
import { cn } from "@/lib/utils";

/**
 * Pauses the decorations inside the returned ref's element while it is
 * scrolled out of view (see `.xmas-decor` in globals.css).
 */
function usePauseOffscreen() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries[entries.length - 1].isIntersecting;
      el.toggleAttribute("data-paused", !visible);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return ref;
}

/**
 * Snow resting on the title letters. Place inside a `relative` box that is
 * exactly the size of the title image.
 */
export function TitleSnow() {
  const { enabled } = useChristmasDecor();
  if (!enabled) return null;

  return <TitleSnowCaps />;
}

function TitleSnowCaps() {
  const ref = usePauseOffscreen();

  return (
    <div
      ref={ref}
      aria-hidden
      className="xmas-decor pointer-events-none absolute inset-0"
    >
      <svg
        viewBox={TITLE_SNOW_VIEWBOX}
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible drop-shadow-[0_1px_1.5px_rgba(8,47,73,0.7)]"
      >
        <defs>
          <linearGradient id="title-snow-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.7" stopColor="#f0f9ff" />
            <stop offset="1" stopColor="#bae6fd" />
          </linearGradient>
        </defs>
        <path
          d={TITLE_SNOW_PATH}
          fill="url(#title-snow-fill)"
          stroke="#e0f2fe"
          strokeWidth={0.4}
        />
      </svg>
      {TITLE_GLINTS.map((glint) => (
        <span
          key={glint.x}
          className="xmas-glint absolute"
          style={{
            left: `${glint.x}%`,
            top: `${glint.y}%`,
            width: glint.size,
            height: glint.size,
            margin: -glint.size / 2,
            animationDelay: `${glint.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Snow lying along the top edge of a panel. Place inside a `relative` box the
 * width of the panel that doesn't clip vertically. `seed` picks the shape.
 */
export function PanelSnow({
  seed,
  className,
}: {
  seed: number;
  className?: string;
}) {
  const { enabled } = useChristmasDecor();
  if (!enabled) return null;

  return <PanelSnowDrift seed={seed} className={className} />;
}

function PanelSnowDrift({
  seed,
  className,
}: {
  seed: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const id = useId();

  // Static once drawn; only a change of panel width redraws it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { snow, icicles } = panelSnow(width, seed);

  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 z-10",
        className,
      )}
      style={{ top: -DRIFT_EDGE, height: DRIFT_HEIGHT }}
    >
      {width > 80 && (
        <svg
          width={width}
          height={DRIFT_HEIGHT}
          className="block drop-shadow-[0_2px_2px_rgba(2,12,27,0.55)]"
        >
          <defs>
            <linearGradient
              id={`${id}-snow`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="2"
              x2="0"
              y2={DRIFT_EDGE + 13}
            >
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.5" stopColor="#eaf6ff" />
              <stop offset="1" stopColor="#a9cfe8" />
            </linearGradient>
            <linearGradient
              id={`${id}-ice`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1={DRIFT_EDGE + 4}
              x2="0"
              y2={DRIFT_HEIGHT}
            >
              <stop offset="0" stopColor="#d6eefc" />
              <stop offset="1" stopColor="#7dc4ea" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <path d={icicles} fill={`url(#${id}-ice)`} />
          <path d={snow} fill={`url(#${id}-snow)`} />
        </svg>
      )}
    </div>
  );
}

/**
 * A string of twinkling lights across the top of the header, and layered
 * snowfall behind it. Place as the first child of a `relative isolate` box;
 * both reach 1.5rem above it, up to the nav bar on the home page, and stay
 * inside it otherwise. Only opacity and transform animate, so the compositor
 * does the work, and everything pauses while scrolled out of view. The mouse
 * effects are in lib/festive-pointer.ts.
 */
export function HeaderFestiveDecor() {
  const { enabled } = useChristmasDecor();
  if (!enabled) return null;

  return <FestiveScene />;
}

function FestiveScene() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) return attachFestivePointer(ref.current);
  }, []);

  return (
    <div ref={ref} aria-hidden className="contents">
      <HeaderSnowfall />
      <FestiveLights />
    </div>
  );
}

function FestiveLights() {
  const ref = usePauseOffscreen();

  return (
    <div
      ref={ref}
      aria-hidden
      // The calculator has a 12px horizontal gutter. Use it as swing clearance
      // while clipping the oversized glow at the viewport edge, not the bulb.
      className="xmas-decor pointer-events-none absolute -inset-x-3 -top-6 z-10 overflow-x-clip"
      style={{ height: LIGHTS_WIRE_SAG + 12 }}
    >
      <div className="absolute inset-x-3 inset-y-0">
        <svg
          viewBox={`0 0 ${LIGHTS_WIRE_WIDTH} ${LIGHTS_WIRE_SAG}`}
          preserveAspectRatio="none"
          fill="none"
          className="absolute inset-x-0 top-0 w-full"
          style={{ height: LIGHTS_WIRE_SAG }}
        >
          {/* Dark cable with a dashed highlight, which reads as twisted wire. */}
          <path
            d={LIGHTS_WIRE_PATH}
            stroke="#0f2e22"
            strokeWidth={2.6}
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={LIGHTS_WIRE_PATH}
            stroke="#3f7a5f"
            strokeWidth={1}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {FESTIVE_BULBS.map((bulb, i) => (
          <span
            key={i}
            data-bulb
            // Every other bulb on phones; the five colours still alternate.
            className={`absolute block h-6 w-3.5 origin-top ${i % 2 ? "max-sm:hidden" : ""}`}
            style={{
              left: `${bulb.x}%`,
              top: bulb.y - 2,
              marginLeft: -7,
              transform: `rotate(${bulb.tilt}deg)`,
            }}
          >
            <span
              className="xmas-bulb-swing block h-full w-full origin-top"
              style={{ animationDelay: `${bulb.delay * 1.3}s` }}
            >
              <FestiveBulbGlass color={bulb.color} />
              <span
                className="xmas-bulb-lit absolute -inset-x-[41px] -bottom-9 -top-9"
                data-twinkle={bulb.twinkle}
                style={{
                  // Hot filament, tight halo, then a wide pool of colour.
                  background: `radial-gradient(ellipse 4px 7px at 50% 52%, #fff 0%, rgba(255,255,255,0.55) 45%, transparent 100%), radial-gradient(circle 20px at 50% 52%, ${bulb.color}cc 0%, ${bulb.color}55 45%, transparent 100%), radial-gradient(circle 46px at 50% 52%, ${bulb.color}38 0%, ${bulb.color}14 50%, transparent 100%)`,
                  animationDelay: `${bulb.delay}s`,
                }}
              />
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

function FestiveBulbGlass({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 14 24" className="absolute inset-0 h-full w-full">
      <path
        d="M4.2 6.5C2 9 1.6 12 2.6 15.2 3.6 18.6 5.6 21.6 7 23.4 8.4 21.6 10.4 18.6 11.4 15.2 12.4 12 12 9 9.8 6.5Z"
        fill={color}
      />
      {/* Shaded right side and a glass highlight on the left. */}
      <path
        d="M9.8 6.5C12 9 12.4 12 11.4 15.2 10.4 18.6 8.4 21.6 7 23.4 9 18 9.6 12 8.4 6.5Z"
        fill="#000"
        opacity={0.25}
      />
      <path
        d="M4.6 9.2C3.7 11 3.7 13 4.3 15"
        fill="none"
        stroke="#fff"
        strokeWidth={1.2}
        strokeLinecap="round"
        opacity={0.75}
      />
      <rect x={3.8} y={1} width={6.4} height={6} rx={1.2} fill="#17402f" />
      <path
        d="M4 3H10M4 5H10"
        stroke="#3f7a5f"
        strokeWidth={0.7}
        opacity={0.8}
      />
    </svg>
  );
}

function HeaderSnowfall() {
  const ref = usePauseOffscreen();
  const [sheets] = useState(buildSnowSheets);

  return (
    <div
      ref={ref}
      aria-hidden
      className="xmas-decor xmas-snowfall pointer-events-none absolute inset-x-0 -top-6 bottom-0 -z-10 overflow-hidden"
    >
      {sheets.map((sheet, i) => (
        <div
          key={i}
          className="xmas-sway absolute inset-y-0"
          style={
            {
              // Spare width for the sway and the lean towards the mouse.
              left: -(sheet.sway + SHEET_PARALLAX[i]),
              right: -(sheet.sway + SHEET_PARALLAX[i]),
              animationDuration: `${sheet.swayDuration}s`,
              "--xmas-sway": `${sheet.sway}px`,
            } as React.CSSProperties
          }
        >
          <div
            className="xmas-sheet absolute inset-x-0 bottom-0"
            style={
              {
                top: -sheet.height,
                backgroundImage: sheet.image,
                backgroundSize: `${sheet.width}px ${sheet.height}px`,
                animationDuration: `${sheet.duration}s`,
                "--xmas-tile": `${sheet.height}px`,
              } as React.CSSProperties
            }
          />
        </div>
      ))}
      {SNOWFLAKES.map((flake, i) => (
        // Each flake rides a full-height column, so translateY(100%) carries
        // it from the top of the snow area to the bottom.
        <span
          key={i}
          className={`xmas-flake absolute inset-y-0 block ${i % 2 ? "max-sm:hidden" : ""}`}
          style={
            {
              left: `${flake.x}%`,
              width: flake.size,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--xmas-drift": `${flake.drift}px`,
            } as React.CSSProperties
          }
        >
          <span
            className="xmas-spin block"
            style={{
              width: flake.size,
              height: flake.size,
              animationDuration: `${flake.spin}s`,
              animationDirection: i % 2 ? "reverse" : undefined,
            }}
          >
            <svg
              viewBox="-11 -11 22 22"
              fill="none"
              stroke="#e6f6ff"
              strokeWidth={1.1}
              strokeLinecap="round"
              className="block h-full w-full"
              style={{ opacity: flake.opacity }}
            >
              {CRYSTAL_ANGLES.map((angle) => (
                <path
                  key={angle}
                  d={CRYSTAL_ARM}
                  transform={`rotate(${angle})`}
                />
              ))}
            </svg>
          </span>
        </span>
      ))}
    </div>
  );
}
