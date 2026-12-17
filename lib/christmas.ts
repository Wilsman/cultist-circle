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

const BULB_COLORS = ["#ef4444", "#22c55e", "#fbbf24", "#38bdf8"] as const;

export type FestiveBulb = {
  /** Left edge position, percent of the strand width. */
  x: number;
  /** Top position in px within the strand. */
  y: number;
  /** Tilt so the bulb hangs along the wire. */
  tilt: number;
  color: string;
  /** Negative delay so the bulbs twinkle out of step. */
  delay: number;
};

// The strand hangs in SWAGS loops across a WIRE_WIDTH x WIRE_HEIGHT box that
// is stretched to the header width.
export const LIGHTS_SWAGS = 4;
export const LIGHTS_WIRE_WIDTH = 1000;
export const LIGHTS_WIRE_TOP = 1;
export const LIGHTS_WIRE_SAG = 30;
const BULBS_PER_SWAG = 4;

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

export const FESTIVE_BULBS: FestiveBulb[] = Array.from(
  { length: LIGHTS_SWAGS * BULBS_PER_SWAG },
  (_, n) => {
    const swag = Math.floor(n / BULBS_PER_SWAG);
    const t = ((n % BULBS_PER_SWAG) + 1) / (BULBS_PER_SWAG + 1);
    return {
      x: ((swag + t) * swagWidth * 100) / LIGHTS_WIRE_WIDTH,
      // The quadratic's control point sits at the sag depth, so the curve
      // itself only reaches half of it; wireY gives the true height.
      y: wireY(t),
      tilt: (0.5 - t) * 40,
      color: BULB_COLORS[n % BULB_COLORS.length],
      delay: -((n * 0.7) % 2.4),
    };
  },
);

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
  /** A six-armed flake, or a plain soft dot. */
  crystal: boolean;
};

// Fixed pseudo-random layout so every visitor gets the same, render-pure snow.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const rand = seeded(1225);
export const SNOWFLAKES: Snowflake[] = Array.from({ length: 32 }, (_, i) => {
  const crystal = i % 3 === 0;
  const duration = 8 + rand() * 7;
  return {
    x: rand() * 100,
    size: crystal ? 10 + rand() * 7 : 4 + rand() * 4,
    opacity: 0.45 + rand() * 0.5,
    duration,
    delay: -rand() * duration,
    drift: (rand() - 0.5) * 60,
    crystal,
  };
});
