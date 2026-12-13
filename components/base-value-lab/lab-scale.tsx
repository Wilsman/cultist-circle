"use client";

import { useEffect, useRef, type RefObject } from "react";

const HEIGHT = 18;
const GAP = 8;
/** Pull and drag on the needle. It swings a little past the page, then rests. */
const PULL = 150;
const DRAG = 17;

const GRAY = [148, 163, 184];
const AMBER = [251, 191, 36];

/** 1 at the centre, falling away to 0 about two widths out. */
const bump = (distance: number, width: number) =>
  Math.exp(-((distance / width) ** 2));

/**
 * The measuring scale along the bottom of the lab bar. Its needle points at
 * the open page, and the ticks rise under the mouse or the focused link.
 * Decoration only: the links themselves say which page is open.
 */
export function LabScale({
  nav,
  path,
  count,
}: {
  nav: RefObject<HTMLElement | null>;
  path: string;
  count: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const aim = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const links = nav.current;
    // The full-width bar, not the narrower row the links sit in.
    const bar = el?.closest("header");
    const ctx = el?.getContext("2d");
    if (!el || !links || !bar || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let needle: number | null = null;
    let target: number | null = null;
    let speed = 0;
    let hoverX = 0;
    let hoverTarget = 0;
    let hover = 0;
    let hovering = false;
    let frame = 0;
    let last = 0;

    const draw = () => {
      ctx.clearRect(0, 0, width, HEIGHT);
      for (let i = 0; i * GAP <= width; i++) {
        const x = i * GAP + 0.5;
        // The needle covers a tick it lands on, so they don't sit side by side.
        if (needle !== null && Math.abs(x - needle) < 3.5) continue;
        const near = needle === null ? 0 : bump(x - needle, 24);
        const under = hover * bump(x - hoverX, 34);
        const height = (i % 5 ? 3 : 6) + Math.max(near * 6, under * 7);
        const [r, g, b] = GRAY.map((c, n) => c + (AMBER[n] - c) * near);
        // The scale fades out towards the edges of the window.
        const edge = Math.min(1, x / 120, (width - x) / 120);
        const alpha = Math.min(1, 0.24 + near * 0.5 + under * 0.55) * edge;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.max(0, alpha)})`;
        ctx.fillRect(x - 0.5, HEIGHT - height, 1, height);
      }
      if (needle === null) return;
      ctx.save();
      ctx.shadowColor = "rgba(251, 191, 36, 0.8)";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "rgb(251, 191, 36)";
      ctx.fillRect(needle - 1, HEIGHT - 15, 2, 15);
      ctx.restore();
    };

    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      let moving = false;
      if (needle !== null && target !== null) {
        speed += ((target - needle) * PULL - speed * DRAG) * dt;
        needle += speed * dt;
        if (Math.abs(target - needle) < 0.1 && Math.abs(speed) < 2) {
          needle = target;
          speed = 0;
        } else moving = true;
      }
      const ease = 1 - Math.exp(-dt * 16);
      hoverX += (hoverTarget - hoverX) * ease;
      hover += ((hovering ? 1 : 0) - hover) * ease;
      if (Math.abs(hover - (hovering ? 1 : 0)) < 0.01) hover = hovering ? 1 : 0;
      else moving = true;
      if (hover && Math.abs(hoverTarget - hoverX) > 0.2) moving = true;
      draw();
      frame = moving ? requestAnimationFrame(step) : 0;
    };
    // Only runs while something moves.
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };

    const centre = (link: Element) => {
      const box = link.getBoundingClientRect();
      return box.left + box.width / 2 - bar.getBoundingClientRect().left;
    };
    /**
     * `jump` follows the page's layout, where a swing would look wrong. A
     * swing under way carries on: opening a page can itself change the layout,
     * by adding a scrollbar.
     */
    const point = (jump: boolean) => {
      const resting = needle === target;
      const link = links.querySelector("[aria-current]");
      target = link ? Math.round(centre(link)) : null;
      if (
        (jump && resting) ||
        needle === null ||
        target === null ||
        still.matches
      ) {
        needle = target;
        speed = 0;
        draw();
      } else {
        // Resizing wipes the canvas, so don't leave it blank until next frame.
        draw();
        wake();
      }
    };
    aim.current = () => point(false);

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      width = bar.clientWidth;
      el.width = Math.round(width * ratio);
      el.height = Math.round(HEIGHT * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      point(true);
    };
    const onScroll = () => point(true);

    const rise = (x: number) => {
      if (still.matches) return;
      hoverTarget = x;
      if (hover < 0.05) hoverX = x;
      hovering = true;
      wake();
    };
    const settle = () => {
      hovering = false;
      wake();
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "mouse")
        rise(event.clientX - bar.getBoundingClientRect().left);
    };
    const onFocus = (event: FocusEvent) => {
      const link = event.target as Element;
      if (link.matches(":focus-visible")) rise(centre(link));
    };

    const observer = new ResizeObserver(resize);
    observer.observe(bar);
    links.addEventListener("scroll", onScroll, { passive: true });
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerleave", settle);
    bar.addEventListener("focusin", onFocus);
    bar.addEventListener("focusout", settle);
    // The links change width when the site's font arrives.
    let gone = false;
    document.fonts.ready.then(() => {
      if (!gone) point(true);
    });
    return () => {
      gone = true;
      aim.current = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      links.removeEventListener("scroll", onScroll);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerleave", settle);
      bar.removeEventListener("focusin", onFocus);
      bar.removeEventListener("focusout", settle);
    };
  }, [nav]);

  // Logging in adds links, which can be the open page.
  useEffect(() => aim.current?.(), [path, count]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 w-full"
      style={{ height: HEIGHT }}
    />
  );
}
