// Christmas decorations season: 1 December to 7 January (local time).
// Covers the usual Tarkov Christmas event window.
export function isChristmasSeason(date: Date = new Date()): boolean {
  const month = date.getMonth(); // 0-based
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 7);
}

// Snow resting on the top edge of each letter of
// /images/cultist-calculator-title.webp, in that image's pixel space.
export const TITLE_SNOW_VIEWBOX = "0 0 548 176";
export const TITLE_SNOW_PATH =
  "M82.2 15.2C81 12.5 85 6.8 88 6.4Q92.5 3.4 98.3 6.7Q103.6 4.2 108.7 7.3Q113.8 4.2 119 6.4C122.5 7.2 126 12.5 124.8 15.2Q113.4 14.2 101.9 14.6C101.9 19 98.1 19 98.1 14.6Q90.2 13.6 82.2 15.2Z" +
  "M142.2 15.2C141 12.5 145 8.9 148 8.6Q150.9 6.6 154 8.6C157.5 9.1 161 12.5 159.8 15.2Q151 13.6 142.2 15.2Z" +
  "M184.2 15.2C183 12.5 187 8.9 190 8.6Q192.2 6.6 196 8.6C199.5 9.1 203 12.5 201.8 15.2Q198.3 14.2 194.9 14.6C194.9 17 191.1 17 191.1 14.6Q187.6 13.6 184.2 15.2Z" +
  "M235.2 14.2C234 11.5 238 7.6 241 7.3Q246.2 4 250 6.5C253.5 6.9 257 10.5 255.8 13.2Q245.5 12.1 235.2 14.2Z" +
  "M256.2 31.7C255 29 259 23.5 262 23.1Q266.3 19.8 271.7 21.8Q276.7 16.1 281.3 21Q285.3 14.9 291 18.9C294.5 19.4 298 24.5 296.8 27.2Q289.8 27.9 282.9 28.3C282.9 30.7 279.1 30.7 279.1 28.3Q267.6 29 256.2 31.7Z" +
  "M306.2 15.2C305 12.5 309 7.1 312 6.7Q316.1 2.4 321 8Q325.1 4.4 330 6.7Q334.7 4.2 339 6.7C342.5 7.5 346 12.5 344.8 15.2Q332.3 14.2 319.9 14.6C319.9 18 316.1 18 316.1 14.6Q311.1 13.6 306.2 15.2Z" +
  "M358.2 15.7C357 13 361 6.8 364 6.4Q369.9 2.3 376.3 6.9Q381.6 4.1 388.7 7.7Q394.7 2.2 401 6.4C404.5 7.2 408 13 406.8 15.7Q398.8 14.7 390.9 15.1C390.9 20.5 387.1 20.5 387.1 15.1Q372.6 14.1 358.2 15.7Z" +
  "M411.2 15.2C410 12.5 414 5.9 417 5.4Q423.3 2.3 429.2 6.2Q436 2.3 441.5 5.6Q447.8 2.5 453.8 6.1Q460.3 0.4 466 5.4C469.5 6.4 473 12.5 471.8 15.2Q464.3 14.2 456.9 14.6C456.9 19 453.1 19 453.1 14.6Q441.5 14.2 429.9 14.6C429.9 17 426.1 17 426.1 14.6Q418.6 13.6 411.2 15.2Z";

// Glints that flash on the snow caps, percent of the title image.
export const TITLE_GLINTS = [
  { x: 18.6, y: 4, size: 13, delay: 0 },
  { x: 36, y: 6, size: 9, delay: -3.1 },
  { x: 52.4, y: 11, size: 11, delay: -1.4 },
  { x: 69, y: 4, size: 10, delay: -4.2 },
  { x: 84, y: 3, size: 13, delay: -2.3 },
] as const;

const BULB_COLORS = [
  "#ff3b3b",
  "#2ee66b",
  "#ffb520",
  "#38b6ff",
  "#e15bff",
] as const;

export type FestiveBulb = {
  /** Centre position, percent of the strand width. */
  x: number;
  /** Top position in px within the strand. */
  y: number;
  /** Tilt so the bulb hangs along the wire. */
  tilt: number;
  color: string;
  /** Which of the twinkle patterns in globals.css it follows. */
  twinkle: "glow" | "sparkle" | "chase";
  /** Negative delay so the bulbs twinkle out of step. */
  delay: number;
};

// The strand hangs in SWAGS loops across a WIRE_WIDTH x WIRE_HEIGHT box that
// is stretched to the header width.
export const LIGHTS_SWAGS = 4;
export const LIGHTS_WIRE_WIDTH = 1000;
export const LIGHTS_WIRE_TOP = 1;
export const LIGHTS_WIRE_SAG = 36;
const BULBS_PER_SWAG = 5;

const swagWidth = LIGHTS_WIRE_WIDTH / LIGHTS_SWAGS;
const wireY = (t: number) =>
  (1 - t) * (1 - t) * LIGHTS_WIRE_TOP +
  2 * (1 - t) * t * LIGHTS_WIRE_SAG +
  t * t * LIGHTS_WIRE_TOP;

/** SVG path of the wire: one quadratic curve per swag. */
export const LIGHTS_WIRE_PATH = Array.from(
  { length: LIGHTS_SWAGS },
  (_, i) =>
    `Q${i * swagWidth + swagWidth / 2} ${LIGHTS_WIRE_SAG} ${(i + 1) * swagWidth} ${LIGHTS_WIRE_TOP}`,
).reduce((d, segment) => `${d} ${segment}`, `M0 ${LIGHTS_WIRE_TOP}`);

const TWINKLES = ["glow", "chase", "sparkle"] as const;

export const FESTIVE_BULBS: FestiveBulb[] = Array.from(
  { length: LIGHTS_SWAGS * BULBS_PER_SWAG },
  (_, n) => {
    const swag = Math.floor(n / BULBS_PER_SWAG);
    const t = ((n % BULBS_PER_SWAG) + 0.5) / BULBS_PER_SWAG;
    return {
      x: ((swag + t) * swagWidth * 100) / LIGHTS_WIRE_WIDTH,
      // The quadratic's control point sits at the sag depth, so the curve
      // itself only reaches half of it; wireY gives the true height.
      y: wireY(t),
      tilt: (0.5 - t) * 36,
      color: BULB_COLORS[n % BULB_COLORS.length],
      twinkle: TWINKLES[n % TWINKLES.length],
      delay: -((n * 0.7) % 5),
    };
  },
);

// Fixed pseudo-random layout so every visitor gets the same, render-pure snow.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** One arm of a snow crystal, pointing up from the centre, 10 units long. */
export const CRYSTAL_ARM =
  "M0 0V-10M0-4.2 2.6-6.8M0-4.2-2.6-6.8M0-7 1.8-8.8M0-7-1.8-8.8";
export const CRYSTAL_ANGLES = [0, 60, 120, 180, 240, 300] as const;

/**
 * A sheet of snow: one tile of flakes repeated over the header and slid down
 * by exactly one tile, so it loops without a seam. However many flakes a
 * sheet holds, the browser only moves a single layer.
 */
export type SnowSheet = {
  /** CSS background-image value. */
  image: string;
  width: number;
  height: number;
  /** Seconds to fall one tile. */
  duration: number;
  /** Sideways sway either side of centre, px. */
  sway: number;
  swayDuration: number;
};

type SheetSpec = Omit<SnowSheet, "image"> & {
  seed: number;
  dots: number;
  crystals: number;
  /** Smallest and largest dot radius. */
  radius: [number, number];
  opacity: [number, number];
  /** Out-of-focus flakes fade from the centre; the rest have a solid core. */
  soft?: boolean;
};

// Far to near. Tile sizes differ so the repeats never line up.
const SHEET_SPECS: SheetSpec[] = [
  { seed: 11, width: 310, height: 230, duration: 17, sway: 8, swayDuration: 7, dots: 46, crystals: 0, radius: [0.8, 1.4], opacity: [0.3, 0.65] },
  { seed: 29, width: 430, height: 290, duration: 13, sway: 16, swayDuration: 9, dots: 32, crystals: 0, radius: [1.4, 2.3], opacity: [0.45, 0.8] },
  { seed: 47, width: 570, height: 350, duration: 10, sway: 26, swayDuration: 11, dots: 15, crystals: 5, radius: [2.2, 3.4], opacity: [0.55, 0.9] },
  { seed: 83, width: 890, height: 470, duration: 7, sway: 40, swayDuration: 8, dots: 7, crystals: 0, radius: [7, 13], opacity: [0.12, 0.24], soft: true },
];

function sheetSvg(spec: SheetSpec): string {
  const rand = seeded(spec.seed);
  const between = ([min, max]: [number, number]) => min + rand() * (max - min);
  const total = spec.dots + spec.crystals;
  // Stratify the flakes down the tile so there are no bare bands.
  const place = (i: number, margin: number) => {
    const x = margin + rand() * (spec.width - margin * 2);
    const y = margin + ((i + rand()) / total) * (spec.height - margin * 2);
    return [x.toFixed(1), y.toFixed(1)];
  };
  let body = "";
  for (let i = 0; i < total; i++) {
    // Spread the crystals between the dots.
    const isCrystal =
      Math.floor(((i + 1) * spec.crystals) / total) >
      Math.floor((i * spec.crystals) / total);
    if (isCrystal) {
      const [x, y] = place(i, 12);
      const scale = (0.55 + rand() * 0.35).toFixed(2);
      const turn = (rand() * 60).toFixed(0);
      body += `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})" opacity="${between(spec.opacity).toFixed(2)}">${CRYSTAL_ANGLES.map((a) => `<path d="${CRYSTAL_ARM}" transform="rotate(${a})"/>`).join("")}</g>`;
    } else {
      const radius = between(spec.radius);
      const [x, y] = place(i, radius + 1);
      body += `<circle cx="${x}" cy="${y}" r="${radius.toFixed(1)}" fill="url(#f)" opacity="${between(spec.opacity).toFixed(2)}"/>`;
    }
  }
  const core = spec.soft ? 0.2 : 0.55;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}" fill="none" stroke-linecap="round"><defs><radialGradient id="f"><stop offset="${core}" stop-color="#f4fbff"/><stop offset="1" stop-color="#dff3ff" stop-opacity="0"/></radialGradient></defs><g stroke="#e6f6ff" stroke-width="1.1">${body.replaceAll("<circle", '<circle stroke="none"')}</g></svg>`;
}

/** Builds the sheets; call only when the snow is shown. */
export function buildSnowSheets(): SnowSheet[] {
  return SHEET_SPECS.map((spec) => ({
    image: `url("data:image/svg+xml,${encodeURIComponent(sheetSvg(spec))}")`,
    width: spec.width,
    height: spec.height,
    duration: spec.duration,
    sway: spec.sway,
    swayDuration: spec.swayDuration,
  }));
}

/** Room for the drift above the panel edge, and the total drawing height. */
export const DRIFT_EDGE = 12;
export const DRIFT_HEIGHT = 30;

/**
 * Snow lying along the top edge of a panel `width` px wide: a drift with an
 * uneven top, drooping over the edge, and a few icicles. Drawn to the real
 * width, so it never stretches or repeats.
 */
export function panelSnow(width: number, seed: number) {
  const rand = seeded(seed);
  const between = (min: number, max: number) => min + rand() * (max - min);
  const f = (n: number) => n.toFixed(1);

  const contour = (minStep: number, maxStep: number, y: () => number) => {
    const points: [number, number][] = [];
    for (let x = between(minStep, maxStep) / 2; x < width - minStep / 2; ) {
      // Thin out towards the rounded corners.
      const taper = Math.min(1, x / 40, (width - x) / 40);
      points.push([x, DRIFT_EDGE + (y() - DRIFT_EDGE) * (0.4 + taper * 0.6)]);
      x += between(minStep, maxStep);
    }
    return points;
  };
  // Curves through the midpoints, using the points as control points.
  const smooth = (points: [number, number][], end: [number, number]) =>
    points
      .map(([x, y], i) => {
        const next = points[i + 1];
        const [ex, ey] = next ? [(x + next[0]) / 2, (y + next[1]) / 2] : end;
        return `Q${f(x)} ${f(y)} ${f(ex)} ${f(ey)}`;
      })
      .join("");

  const start: [number, number] = [1, DRIFT_EDGE + 5];
  const end: [number, number] = [width - 1, DRIFT_EDGE + 5];
  const crest = contour(26, 64, () => between(-1, 8));
  let deep = false;
  const droop = contour(13, 30, () => {
    deep = !deep;
    return DRIFT_EDGE + (deep ? between(7, 14) : between(1, 5));
  });

  const snow = `M${f(start[0])} ${start[1]}${smooth(crest, end)}${smooth([...droop].reverse(), start)}Z`;
  const icicles = droop
    .filter(([x, y]) => y > DRIFT_EDGE + 8 && x > 24 && x < width - 24)
    .filter(() => rand() < 0.35)
    .map(([x]) => {
      const half = between(1.4, 2.2);
      const top = DRIFT_EDGE + 4;
      return `M${f(x - half)} ${top}L${f(x)} ${f(between(DRIFT_EDGE + 11, DRIFT_HEIGHT - 1))}L${f(x + half)} ${top}Z`;
    })
    .join("");
  return { snow, icicles };
}

export type Snowflake = {
  /** Left position, percent of the snow area. */
  x: number;
  size: number;
  opacity: number;
  /** Fall time in seconds. */
  duration: number;
  /** Negative delay so the snow is already falling on load. */
  delay: number;
  /** Sideways drift over one fall, px. */
  drift: number;
  /** Seconds per full turn. */
  spin: number;
};

// A few big crystals that tumble on their own in front of the sheets.
const rand = seeded(1225);
export const SNOWFLAKES: Snowflake[] = Array.from({ length: 9 }, (_, i) => {
  const duration = 9 + rand() * 6;
  return {
    // One per ninth of the width, so they never bunch up.
    x: ((i + rand()) / 9) * 100,
    size: 15 + rand() * 11,
    opacity: 0.55 + rand() * 0.4,
    duration,
    delay: -rand() * duration,
    drift: 20 + rand() * 40,
    spin: 9 + rand() * 9,
  };
});
