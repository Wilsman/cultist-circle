// Setups we ask for by name: the guns most likely to help players reach 350k
// or 400k cheaply, and checks of our own assumptions. The picker can't choose
// these, because it only narrows down one gun at a time.

import type { Filler, LabTest, Subject } from "./base-value-lab";
import { MIN_PEOPLE } from "./base-value-minimum";
import { setupKey } from "./base-value-review";

/** How many different people should run each wanted setup. */
export const WANTED_RESULTS = MIN_PEOPLE;

/** `gun` raises a gun's safe minimum, `check` tests our own assumptions. */
export type WantedKind = "gun" | "check";

interface WantedSetup {
  id: string;
  kind: WantedKind;
  subjectId: string;
  qty?: number;
  fillers: Filler[];
  /** What the test is for. Must never hint at the timer we expect. */
  why: string;
}

const item = (itemId: string, name: string, baseValue: number): Filler => ({
  itemId,
  name,
  baseValue,
  qty: 1,
});

// All cheap on the flea or from traders in both PvE and PvP.
const RAM_STICK = item("57347baf24597738002c6178", "RAM stick", 39_000);
const NT4_SUPPRESSOR = item(
  "57da93632459771cb65bf83f",
  "KAC QDSS NT4 5.56x45 sound suppressor (Black)",
  47_712,
);
const UZI_GRIP = item(
  "6699313af74fef4dfd0b04f6",
  "UZI K-Grip handguard",
  5_123,
);
const SPEAR_SUPPRESSOR = item(
  "652911e650dc782999054b9d",
  "MCX-SPEAR SLX68-MG-QD 6.8x51 sound suppressor",
  50_025,
);
const NORINCO_SUPPRESSOR = item(
  "69f9f0d3df2c2358a9041867",
  "Norinco VQX-191 5.8x42 sound suppressor",
  49_000,
);
const VIPER_HANDGUARD = item(
  "5d00e0cbd7ad1a6c6566a42d",
  "AR-15 Strike Industries Viper carbine length M-LOK handguard",
  4_275,
);
const VECTOR_BARREL = item(
  "5fbbc366ca32ed67276c1557",
  "KRISS Vector 9x19 5 inch barrel",
  8_200,
);
const HEKATE_SUPPRESSOR = item(
  "673f0b36536d64240f01acd6",
  "CGS Hekate DT .338 LM sound suppressor",
  79_500,
);
const KUNAI = item(
  "66b37ea4c5d72b0277488439",
  "Tamatthi kunai knife replica",
  85_643,
);
const P90_SUPPRESSOR = item(
  "5cebec00d7f00c065c53522a",
  "FN P90 Attenuator 5.7x28 sound suppressor",
  63_450,
);

const ALONE = "Checks if one of these guns is enough for 350k by itself.";
const PARTS = "Checks how much parts attached to other parts count for.";
const TIMER_LINE =
  "No gun in this one. It checks exactly where the 350k line is, using items whose value we know.";

const MP5 =
  "sheet-pvp-hk-mp5-9x19-submachine-gun-navy-3-round-burst-default-100";
/** The TOZ-106 with a PK-120 sight. */
const TOZ_PK120 = "088fb8fe";
const FLOPPY_DISK = "item-pve-08060f2a";

// In the order we want them. Any result is useful: a longer timer than the
// gun's listed value should give raises its minimum.
const WANTED: readonly WantedSetup[] = [
  // Lone Star TX-15 DML
  {
    id: "wanted-tx15-alone",
    kind: "gun",
    subjectId: "gun-pve-c463d107",
    fillers: [],
    why: ALONE,
  },
  // HK G28
  {
    id: "wanted-g28-alone",
    kind: "gun",
    subjectId: "gun-pve-5d490dd8",
    fillers: [],
    why: ALONE,
  },
  // Saiga-12K automatic
  {
    id: "wanted-saiga12k-alone",
    kind: "gun",
    subjectId: "gun-pve-0a0052f4",
    fillers: [],
    why: ALONE,
  },
  // Remington R11 RSASS
  {
    id: "wanted-rsass-350k",
    kind: "gun",
    subjectId: "gun-pve-5637d46c",
    fillers: [SPEAR_SUPPRESSOR],
    why: "Checks if this gun and one cheap item are enough for 350k.",
  },
  // FN Five-seveN MK2 (FDE)
  {
    id: "wanted-fiveseven-3x",
    kind: "gun",
    subjectId: "gun-pve-1e531da7",
    fillers: [NORINCO_SUPPRESSOR],
    why: "Checks if three of these guns would be enough for 350k and 400k.",
  },
  {
    id: "wanted-mp5-second",
    kind: "gun",
    subjectId: MP5,
    fillers: [VIPER_HANDGUARD, VECTOR_BARREL],
    why: "Checks if four of these guns are enough for 350k, and five for 400k. You can buy it from Peacekeeper without the flea.",
  },
  // One splits just above what 4x would give and one just below.
  {
    id: "wanted-toz-pk120-a",
    kind: "check",
    subjectId: TOZ_PK120,
    fillers: [RAM_STICK, NT4_SUPPRESSOR],
    why: PARTS,
  },
  {
    id: "wanted-toz-pk120-b",
    kind: "check",
    subjectId: TOZ_PK120,
    fillers: [RAM_STICK, NT4_SUPPRESSOR, UZI_GRIP],
    why: PARTS,
  },
  // Every minimum relies on the 350k line and on normal items' listed values.
  // These two total 348,996 and 351,215.
  {
    id: "wanted-timer-under-350k",
    kind: "check",
    subjectId: FLOPPY_DISK,
    qty: 4,
    fillers: [HEKATE_SUPPRESSOR],
    why: TIMER_LINE,
  },
  {
    id: "wanted-timer-over-350k",
    kind: "check",
    subjectId: FLOPPY_DISK,
    qty: 3,
    fillers: [KUNAI, P90_SUPPRESSOR],
    why: TIMER_LINE,
  },
];

export interface WantedRequest {
  subject: Subject;
  kind: WantedKind;
  /** The setup to run. Its id is ours, not a saved test's. */
  test: LabTest;
  /** Who already has a counted result for it. */
  people: string[];
  why: string;
}

/** Wanted setups that still need results, in the order we want them. */
export function wantedRequests(
  subjects: readonly Subject[],
  tests: readonly (LabTest & { contributor?: string })[],
): WantedRequest[] {
  return WANTED.flatMap(({ id, kind, subjectId, qty = 1, fillers, why }) => {
    const subject = subjects.find((s) => s.id === subjectId);
    if (!subject) return [];
    const test: LabTest = {
      id,
      mode: subject.mode,
      createdAt: "",
      entries: [{ subjectId, qty }],
      fillers,
      timer: null,
    };
    const key = setupKey(test);
    const people = [
      ...new Set(
        tests
          .filter((t) => t.timer && !t.excluded && setupKey(t) === key)
          .flatMap((t) => t.contributor ?? []),
      ),
    ];
    return people.length < WANTED_RESULTS
      ? [{ subject, kind, test, people, why }]
      : [];
  });
}
