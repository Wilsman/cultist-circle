// Setups we ask for by name because they answer a question the picker can't:
// it skips guns whose tests disagree, and those are the ones that matter most.

import type { Filler, LabTest, Subject } from "./base-value-lab";
import { setupKey } from "./base-value-review";

/** How many different people should run each wanted setup. */
export const WANTED_RESULTS = 2;

interface WantedSetup {
  id: string;
  subjectId: string;
  fillers: Filler[];
}

const RUN_POSTER: Filler = {
  itemId: "675a1e502eac6c76e104ea1e",
  name: "RUN poster",
  baseValue: 80_000,
  qty: 1,
};
const UMP_STOCK: Filler = {
  itemId: "5fc3e4ee7283c4046c5814af",
  name: "HK UMP polymer stock",
  baseValue: 6_500,
  qty: 1,
};
const UZI_GRIP: Filler = {
  itemId: "6699313af74fef4dfd0b04f6",
  name: "UZI K-Grip handguard",
  baseValue: 5_123,
  qty: 1,
};

/** The TOZ-106 with a PK-120 sight, whose tests disagree. */
const TOZ_PK120 = "088fb8fe";

// Together these check what a part two mounts deep counts for: one splits just
// above the nested prediction (4x) and one just below. They also settle which
// of the build's conflicting tests is wrong.
const WANTED: readonly WantedSetup[] = [
  {
    id: "wanted-toz-pk120-a",
    subjectId: TOZ_PK120,
    fillers: [RUN_POSTER, UMP_STOCK],
  },
  {
    id: "wanted-toz-pk120-b",
    subjectId: TOZ_PK120,
    fillers: [RUN_POSTER, UMP_STOCK, UZI_GRIP],
  },
];

export interface WantedRequest {
  subject: Subject;
  /** The setup to run. Its id is ours, not a saved test's. */
  test: LabTest;
  /** Different people whose result already counts. */
  results: number;
}

/** Wanted setups that still need results, in the order we want them. */
export function wantedRequests(
  subjects: readonly Subject[],
  tests: readonly (LabTest & { contributor?: string })[],
): WantedRequest[] {
  return WANTED.flatMap(({ id, subjectId, fillers }) => {
    const subject = subjects.find((s) => s.id === subjectId);
    if (!subject) return [];
    const test: LabTest = {
      id,
      mode: subject.mode,
      createdAt: "",
      entries: [{ subjectId, qty: 1 }],
      fillers,
      timer: null,
    };
    const key = setupKey(test);
    const results = new Set(
      tests
        .filter((t) => t.timer && !t.excluded && setupKey(t) === key)
        .map((t) => t.contributor ?? "owner"),
    ).size;
    return results < WANTED_RESULTS ? [{ subject, test, results }] : [];
  });
}
