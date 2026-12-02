import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// Link preview images (Discord, X, iMessage...). Each route's
// opengraph-image.tsx calls renderShareCard, and Next renders it once at
// build time, so serving it costs no server work per request.

export const shareCardSize = { width: 1200, height: 630 };
export const shareCardContentType = "image/png";

const BG = "#0b1118";
const LINE = "rgba(255,255,255,0.08)";
const TEXT = "#f1f5f9";
const MUTED = "#8b98a9";
const BRAND = "#22d3ee";

type Pair = [label: string, value: string];

type PanelSpec = {
  rows: Pair[];
  /** Highlighted row under a divider. */
  total?: Pair;
  /** 0..1 fill of the bar under the total. */
  progress?: number;
  /** Small caption under the bar. */
  footer?: Pair;
};

// title: one string per card, "\n" between lines (no automatic wrapping).
type CardSpec = { title: string; alt: string; panel?: PanelSpec };

// Base values from the 2026-10 PVP item snapshot
// (tools/base-value-lab/items-pvp.json). Timers match the FAQ.
const CARDS = {
  home: {
    title: "Find the cheapest\nCultist Circle\nsacrifice",
    alt: "Cultist Circle calculator: four items adding up past the 400,000 base value target",
    panel: {
      rows: [
        ["Bronze lion figurine", "162,935"],
        ["SG-C10 transmitter", "145,500"],
        ["Golden rooster", "90,566"],
        ["Gas analyzer", "21,697"],
      ],
      total: ["Total", "420,698"],
      progress: 1,
      footer: ["400,000 target", "6h chance"],
    },
  },
  recipes: {
    title: "Cultist Circle\nrecipes",
    alt: "Cultist Circle recipes: exact items that give a set reward",
    panel: {
      rows: [
        ["Sacrifice", "Wedge figurine"],
        ["Timer", "66 min"],
      ],
      total: ["Reward", "CS gas grenade"],
    },
  },
  tracker: {
    title: "Ritual tracker",
    alt: "Cultist Circle ritual tracker: countdowns and returned rewards",
    panel: {
      rows: [
        ["Sacrificed", "420,698"],
        ["Timer", "6h"],
      ],
      total: ["Ready in", "2h 14m"],
      progress: 0.63,
      footer: ["Started 09:41", "Reminder on"],
    },
  },
  scan: {
    title: "Stash Scan",
    alt: "Stash Scan: find Cultist Circle items in a stash screenshot",
    panel: {
      rows: [
        ["Screenshot", "stash.png"],
        ["Items found", "48"],
      ],
      total: ["Cheapest 400k", "4 items"],
      progress: 1,
    },
  },
  baseValues: {
    title: "Base values for\nevery Tarkov item",
    alt: "Escape from Tarkov item base values for the Cultist Circle",
    panel: {
      rows: [
        ["LEDX", "970,000"],
        ["Bronze lion figurine", "162,935"],
        ["SG-C10 transmitter", "145,500"],
        ["Tetriz", "120,000"],
      ],
    },
  },
  faq: {
    title: "How the Cultist\nCircle works",
    alt: "Cultist Circle help: base value thresholds and ritual timers",
    panel: {
      rows: [
        ["350,001+", "14h"],
        ["400,000+", "25% 6h chance"],
      ],
      total: ["Max items", "5"],
    },
  },
  updates: {
    title: "Changelog",
    alt: "Cultist Circle changelog",
  },
} satisfies Record<string, CardSpec>;

export type ShareCardName = keyof typeof CARDS;

export function shareCardAlt(name: ShareCardName) {
  return CARDS[name].alt;
}

async function loadAssets() {
  const root = process.cwd();
  const [semi, mono, monoMedium, logo] = await Promise.all([
    readFile(join(root, "assets/fonts/Geist-SemiBold.ttf")),
    readFile(join(root, "assets/fonts/GeistMono-Regular.ttf")),
    readFile(join(root, "assets/fonts/GeistMono-Medium.ttf")),
    readFile(join(root, "assets/og/logo.svg")),
  ]);
  return {
    fonts: [
      { name: "Geist", data: semi, weight: 600 as const, style: "normal" as const },
      { name: "Geist Mono", data: mono, weight: 400 as const, style: "normal" as const },
      { name: "Geist Mono", data: monoMedium, weight: 500 as const, style: "normal" as const },
    ],
    logoSrc: `data:image/svg+xml;base64,${logo.toString("base64")}`,
  };
}

/** Thin guide lines inset from each edge, like a drafting frame. */
function Frame() {
  const inset = 48;
  const { width, height } = shareCardSize;
  const line = { position: "absolute" as const, background: LINE, display: "flex" };
  return (
    <div style={{ position: "absolute", top: 0, left: 0, width, height, display: "flex" }}>
      <div style={{ ...line, left: 0, top: inset, width, height: 1 }} />
      <div style={{ ...line, left: 0, top: height - inset - 1, width, height: 1 }} />
      <div style={{ ...line, top: 0, left: inset, width: 1, height }} />
      <div style={{ ...line, top: 0, left: width - inset - 1, width: 1, height }} />
    </div>
  );
}

function Brand({ logoSrc }: { logoSrc: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoSrc} width={40} height={40} alt="" />
      <div
        style={{
          display: "flex",
          fontFamily: "Geist Mono",
          fontWeight: 500,
          fontSize: 29,
          color: TEXT,
          letterSpacing: -0.5,
        }}
      >
        Cultist Circle
      </div>
    </div>
  );
}

function Row({ pair, strong }: { pair: Pair; strong?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 24,
        color: strong ? TEXT : MUTED,
        fontWeight: strong ? 500 : 400,
      }}
    >
      <span>{pair[0]}</span>
      <span style={{ color: strong ? BRAND : TEXT }}>{pair[1]}</span>
    </div>
  );
}

function Panel({ rows, total, progress, footer }: PanelSpec) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 440,
        flexShrink: 0,
        padding: 28,
        gap: 16,
        borderRadius: 16,
        border: `1px solid ${LINE}`,
        background: "rgba(255,255,255,0.025)",
        fontFamily: "Geist Mono",
        fontSize: 22,
      }}
    >
      {rows.map((pair) => (
        <Row key={pair[0]} pair={pair} />
      ))}
      {total && (
        <div style={{ display: "flex", height: 1, background: LINE, marginTop: 4 }} />
      )}
      {total && <Row pair={total} strong />}
      {progress !== undefined && (
        <div
          style={{
            display: "flex",
            height: 6,
            borderRadius: 3,
            background: "rgba(255,255,255,0.06)",
          }}
        >
          <div
            style={{
              display: "flex",
              width: `${Math.round(progress * 100)}%`,
              borderRadius: 3,
              background: BRAND,
            }}
          />
        </div>
      )}
      {footer && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 18,
            color: MUTED,
          }}
        >
          <span>{footer[0]}</span>
          <span>{footer[1]}</span>
        </div>
      )}
    </div>
  );
}

export async function renderShareCard(name: ShareCardName) {
  const card: CardSpec = CARDS[name];
  const { fonts, logoSrc } = await loadAssets();

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          position: "relative",
          width: "100%",
          height: "100%",
          background: BG,
        }}
      >
        <Frame />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            width: "100%",
            height: "100%",
            padding: "0 96px 0 104px",
            gap: 64,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 28, flex: 1 }}>
            <Brand logoSrc={logoSrc} />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                fontFamily: "Geist",
                fontWeight: 600,
                fontSize: card.panel ? 56 : 72,
                lineHeight: 1.1,
                letterSpacing: card.panel ? -1.5 : -2,
                color: TEXT,
              }}
            >
              {/* Lines are set by hand ("\n" in the title). Within a line,
                  no-break spaces avoid a renderer bug that draws a plain
                  space after "v" too wide ("Tarkov  item"). */}
              {card.title.split("\n").map((line) => (
                <div key={line} style={{ display: "flex" }}>
                  {line.replace(/ /g, "\u00a0")}
                </div>
              ))}
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: "Geist Mono",
                fontSize: 24,
                color: MUTED,
              }}
            >
              cultistcircle.com
            </div>
          </div>
          {card.panel && <Panel {...card.panel} />}
        </div>
      </div>
    ),
    { ...shareCardSize, fonts },
  );
}
