"use client";

import { useEffect, useRef, useState } from "react";
import {
  FESTIVE_BULBS,
  LIGHTS_WIRE_PATH,
  LIGHTS_WIRE_SAG,
  LIGHTS_WIRE_WIDTH,
  SNOWFLAKES,
  TITLE_SNOW_PATH,
  TITLE_SNOW_VIEWBOX,
} from "@/lib/christmas";
import { useChristmasDecor } from "@/hooks/use-christmas-decor";

/**
 * Snow resting on the title letters. Place inside a `relative` box that is
 * exactly the size of the title image.
 */
export function TitleSnow() {
  const { enabled } = useChristmasDecor();
  if (!enabled) return null;

  return (
    <svg
      aria-hidden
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
  );
}

/**
 * A string of twinkling lights across the top of the header, and light
 * snowfall behind it. Place as the first child of a `relative isolate` box;
 * both reach 1.5rem above it, up to the nav bar on the home page, and stay
 * inside it otherwise. Only opacity and transform animate, and the
 * snow pauses while the header is scrolled out of view.
 */
export function HeaderFestiveDecor() {
  const { enabled } = useChristmasDecor();
  if (!enabled) return null;

  return (
    <>
      <HeaderSnowfall />
      <FestiveLights />
    </>
  );
}

function FestiveLights() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 -top-6 z-10"
      style={{ height: LIGHTS_WIRE_SAG + 12 }}
    >
      <svg
        viewBox={`0 0 ${LIGHTS_WIRE_WIDTH} ${LIGHTS_WIRE_SAG}`}
        preserveAspectRatio="none"
        className="absolute inset-x-0 top-0 w-full"
        style={{ height: LIGHTS_WIRE_SAG }}
      >
        <path
          d={LIGHTS_WIRE_PATH}
          fill="none"
          stroke="#1f2937"
          strokeWidth={1.6}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {FESTIVE_BULBS.map((bulb, i) => (
        <span
          key={i}
          className="absolute -ml-1 block h-3 w-2 origin-[50%_-3px] rounded-[50%_50%_45%_45%]"
          style={{
            left: `${bulb.x}%`,
            top: bulb.y + 2,
            background: bulb.color,
            transform: `rotate(${bulb.tilt}deg)`,
          }}
        >
          <span className="absolute -top-1 left-px h-[5px] w-1.5 rounded-[1px] bg-slate-700" />
          <span
            className="xmas-bulb-glow absolute -inset-2.5 rounded-full"
            style={{
              background: `radial-gradient(circle, ${bulb.color} 0%, transparent 70%)`,
              animationDelay: `${bulb.delay}s`,
            }}
          />
        </span>
      ))}
    </div>
  );
}

function HeaderSnowfall() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      data-paused={visible ? undefined : ""}
      className="xmas-snowfall pointer-events-none absolute inset-x-0 -top-6 bottom-0 -z-10 overflow-hidden"
    >
      {SNOWFLAKES.map((flake, i) => (
        // Each flake rides a full-height column, so translateY(100%) carries
        // it from the top of the snow area to the bottom.
        <span
          key={i}
          className="xmas-flake absolute inset-y-0 block"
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
          {flake.crystal ? (
            <svg
              viewBox="-6 -6 12 12"
              className="block"
              style={{
                width: flake.size,
                height: flake.size,
                opacity: flake.opacity,
              }}
            >
              <path
                d="M-5 0H5M-2.5-4.33 2.5 4.33M-2.5 4.33 2.5-4.33"
                stroke="#e0f2fe"
                strokeWidth={1.1}
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <span
              className="block rounded-full"
              style={{
                width: flake.size,
                height: flake.size,
                opacity: flake.opacity,
                background:
                  "radial-gradient(circle, #f0f9ff 0%, rgba(240,249,255,0.6) 55%, transparent 75%)",
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
}
