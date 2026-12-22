import { CRYSTAL_ANGLES, CRYSTAL_ARM, FESTIVE_BULBS } from "@/lib/christmas";

/** How far each snow sheet slides with the mouse, px, far to near. */
export const SHEET_PARALLAX = [5, 12, 24, 44] as const;

const PUFF_POOL = 36;
const TRAIL_SPACING = 26; // px of mouse travel per trail flake
const DODGE_RADIUS = 80;
const SNOW_COLOR = "#f0f9ff";
// Match the 14×24px bulb box, 12px clipping gutter and ±5° ambient swing.
const BULB_HALF_WIDTH = 7;
const BULB_HEIGHT = 24;
const LIGHTS_GUTTER = 12;
const AMBIENT_SWING = 5;
const BULB_RADIUS = Math.hypot(BULB_HALF_WIDTH, BULB_HEIGHT);

/** Limit edge bulbs only when a full swing could leave the viewport. */
function fitKnock(index: number, degrees: number, width: number) {
  const bulb = FESTIVE_BULBS[index];
  const clearance = LIGHTS_GUTTER + (Math.min(bulb.x, 100 - bulb.x) / 100) * width;
  if (clearance >= BULB_RADIUS) return degrees;

  // The furthest corner of the bulb box moves by w*cos(a) + h*sin(a).
  // Reserve its static tilt and ambient swing before allowing pointer rotation.
  const maxAngle =
    (Math.asin(clearance / BULB_RADIUS) -
      Math.atan2(BULB_HALF_WIDTH, BULB_HEIGHT)) *
    (180 / Math.PI);
  const limit = Math.max(0, maxAngle - Math.abs(bulb.tilt) - AMBIENT_SWING);
  return clamp(degrees, -limit, limit);
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const spread = (size: number) => (Math.random() - 0.5) * 2 * size;

function crystalImage() {
  const arms = CRYSTAL_ANGLES.map(
    (angle) => `<path d="${CRYSTAL_ARM}" transform="rotate(${angle})"/>`,
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-11 -11 22 22" fill="none" stroke="${SNOW_COLOR}" stroke-width="1.4" stroke-linecap="round">${arms}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * Makes the header snow and lights react to the mouse: the snow leans with
 * it, big flakes dodge it, bulbs it brushes swing and flash, and a click
 * throws a snowball that sends a ripple down the lights.
 *
 * There is no running loop: work happens at most once per frame, only while
 * the mouse moves over the header, and every effect is a short transform or
 * opacity animation. Returns a cleanup function.
 */
export function attachFestivePointer(root: HTMLElement): () => void {
  const snow = root.querySelector<HTMLElement>(".xmas-snowfall");
  if (
    !snow ||
    typeof snow.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return () => {};
  }

  const sheets = [...snow.querySelectorAll<HTMLElement>(".xmas-sway")];
  const flakes = [...snow.querySelectorAll<HTMLElement>(".xmas-spin")];
  const bulbs = [...root.querySelectorAll<HTMLElement>("[data-bulb]")];
  const lits = bulbs.map((el) => el.querySelector<HTMLElement>(".xmas-bulb-lit"));
  const bulbReadyAt = bulbs.map(() => 0);
  const flakeReadyAt = flakes.map(() => 0);

  const crystal = crystalImage();
  const puffs = Array.from({ length: PUFF_POOL }, () => {
    const el = document.createElement("span");
    el.className = "xmas-puff";
    snow.appendChild(el);
    return el;
  });
  let nextPuff = 0;

  /** Throws one flake or spark from (x, y) by (dx, dy), then lets it fall. */
  function puff(x: number, y: number, dx: number, dy: number, color?: string) {
    // The pool is a ring: when it runs out, the oldest flake is reused.
    const el = puffs[nextPuff++ % PUFF_POOL];
    const isCrystal = !color && Math.random() < 0.55;
    const size = isCrystal ? 9 + Math.random() * 8 : 4 + Math.random() * 4;
    el.style.width = el.style.height = `${size}px`;
    el.style.background = isCrystal
      ? `${crystal} center / contain no-repeat`
      : `radial-gradient(circle closest-side, #fff, ${color ?? SNOW_COLOR} 45%, transparent)`;
    const at = (px: number, py: number, turn: number, scale: number) =>
      `translate3d(${px - size / 2}px, ${py - size / 2}px, 0) rotate(${turn}deg) scale(${scale})`;
    const turn = spread(220);
    el.getAnimations().forEach((animation) => animation.cancel());
    el.animate(
      [
        {
          opacity: 1,
          transform: at(x, y, 0, 0.5),
          easing: "cubic-bezier(0.1, 0.7, 0.3, 1)",
        },
        {
          opacity: 0.95,
          transform: at(x + dx, y + dy, turn * 0.6, 1),
          offset: 0.4,
          easing: "ease-in",
        },
        {
          opacity: 0,
          transform: at(x + dx * 1.25, y + dy + 46, turn, 0.7),
        },
      ],
      { duration: 900 + Math.random() * 500 },
    );
  }

  /** Knocks a bulb so it swings to a stop, and flashes it. */
  function knock(index: number, degrees: number, width: number, delay = 0) {
    const bulb = bulbs[index];
    const fittedDegrees = fitKnock(index, degrees, width);
    // Carry on from wherever an earlier knock left it.
    const from = delay ? "0deg" : getComputedStyle(bulb).rotate || "0deg";
    const swing = [1, -0.68, 0.44, -0.26, 0.12, 0].map((k) => ({
      rotate: `${fittedDegrees * k}deg`,
      easing: "ease-in-out",
    }));
    bulb.animate([{ rotate: from, easing: "ease-out" }, ...swing], {
      duration: 1700,
      delay,
    });
    // No opacity on the last frame, so it eases back into its own twinkle.
    lits[index]?.animate(
      [
        { opacity: 1, scale: "1" },
        { opacity: 1, scale: "1.7", offset: 0.18 },
        { opacity: 1, scale: "1.15", offset: 0.6 },
        { scale: "1" },
      ],
      { duration: 850, delay, easing: "ease-out" },
    );
  }

  function leanSnow(amount: number) {
    sheets.forEach((sheet, i) => {
      sheet.style.translate = `${(amount * (SHEET_PARALLAX[i] ?? 0)).toFixed(1)}px 0`;
    });
  }

  let frame = 0;
  let settleTimer = 0;
  let clientX = 0;
  let clientY = 0;
  let last: { x: number; y: number; time: number } | null = null;
  let travelled = 0;

  function update() {
    frame = 0;
    if (!snow || snow.hasAttribute("data-paused")) return;

    // Read everything first, then write, so layout is never forced twice.
    const box = snow.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    if (x < 0 || y < 0 || x > box.width || y > box.height) {
      if (last) {
        last = null;
        leanSnow(0);
      }
      return;
    }
    const now = performance.now();
    const previous = last ?? { x, y, time: now - 16 };
    last = { x, y, time: now };
    const dx = x - previous.x;
    const dy = y - previous.y;
    const speed = clamp(dx / Math.max(now - previous.time, 8), -2.5, 2.5);
    const flakeBoxes = flakes.map((flake, i) =>
      now < flakeReadyAt[i] ? null : flake.getBoundingClientRect(),
    );

    // The snow drifts away from the mouse, and a quick sweep blows it along.
    const lean = -(x / box.width - 0.5) * 0.8;
    leanSnow(clamp(lean + speed * 0.35, -1, 1));
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => leanSnow(lean), 140);

    flakeBoxes.forEach((flakeBox, i) => {
      if (!flakeBox || !flakeBox.width) return;
      const awayX = flakeBox.left + flakeBox.width / 2 - clientX;
      const awayY = flakeBox.top + flakeBox.height / 2 - clientY;
      const distance = Math.hypot(awayX, awayY) || 1;
      if (distance > DODGE_RADIUS) return;
      const push = (DODGE_RADIUS - distance + 30) / distance;
      flakeReadyAt[i] = now + 1300;
      flakes[i].animate(
        [
          { translate: "0 0", easing: "cubic-bezier(0.1, 0.8, 0.3, 1)" },
          {
            translate: `${awayX * push}px ${awayY * push}px`,
            offset: 0.3,
            easing: "ease-in-out",
          },
          { translate: "0 0" },
        ],
        { duration: 1300 },
      );
    });

    FESTIVE_BULBS.forEach((bulb, i) => {
      if (now < bulbReadyAt[i] || !bulbs[i]?.offsetWidth) return;
      const bulbX = (bulb.x / 100) * box.width;
      // Test the whole stretch covered this frame, so fast sweeps still hit.
      const crossed =
        bulbX > Math.min(previous.x, x) - 11 &&
        bulbX < Math.max(previous.x, x) + 11;
      const middleY = (previous.y + y) / 2;
      if (!crossed || middleY < bulb.y - 6 || middleY > bulb.y + 30) return;
      bulbReadyAt[i] = now + 450;
      const force = clamp(Math.abs(speed) * 32, 12, 52);
      knock(i, dx > 0 ? -force : force, box.width);
      for (let n = 0; n < 3; n++) {
        puff(bulbX, bulb.y + 14, speed * 14 + spread(22), 8 + spread(16), bulb.color);
      }
    });

    travelled += Math.hypot(dx, dy);
    if (travelled > TRAIL_SPACING) {
      travelled = 0;
      puff(x, y, dx * 0.5 + spread(18), dy * 0.5 + spread(14));
    }
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    clientX = event.clientX;
    clientY = event.clientY;
    if (!frame) frame = requestAnimationFrame(update);
  }

  function onClick(event: MouseEvent) {
    if (!snow || snow.hasAttribute("data-paused")) return;
    const target = event.target;
    // Leave real controls alone, and skip clicks fired by the keyboard.
    if (
      event.detail === 0 ||
      (target instanceof Element &&
        target.closest("a, button, label, input, [role='dialog']"))
    ) {
      return;
    }
    const box = snow.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (x < 0 || y < 0 || x > box.width || y > box.height) return;

    for (let n = 0; n < 16; n++) {
      const angle = (n / 16) * Math.PI * 2 + spread(0.2);
      const reach = 34 + Math.random() * 52;
      puff(x, y, Math.cos(angle) * reach, Math.sin(angle) * reach * 0.8);
    }
    FESTIVE_BULBS.forEach((bulb, i) => {
      if (!bulbs[i]?.offsetWidth) return;
      const away = (bulb.x / 100) * box.width - x;
      const force = 34 * Math.exp(-Math.abs(away) / 600);
      knock(i, away > 0 ? -force : force, box.width, 1 + Math.abs(away) * 0.9);
    });
  }

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("click", onClick);

  return () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("click", onClick);
    cancelAnimationFrame(frame);
    window.clearTimeout(settleTimer);
    puffs.forEach((el) => el.remove());
  };
}
