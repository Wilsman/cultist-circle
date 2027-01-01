import React from "react";
import { fireEvent, render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScanWithCommit } from "@/components/stash-scan/scan-with-commit";
import {
  StashScanStoreProvider,
  useSharedStashScanStore,
} from "@/hooks/use-stash-scan-store";
import { SELECTED_ITEM_IDS_STORAGE_KEY } from "@/lib/persisted-selected-items";

const { push, warning } = vi.hoisted(() => ({
  push: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), warning, error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ t: (s: string) => s }),
}));
vi.mock("@/hooks/use-items-data", () => ({
  useItemsData: () => ({
    data: [
      {
        id: "test-item",
        name: "Test item",
        shortName: "Test",
        basePrice: 250000,
        lastLowPrice: 10000,
        sellFor: [],
      },
    ],
  }),
}));
vi.mock("@/components/item-socket", () => ({ default: () => null }));
vi.mock("@/components/mode-threshold", () => ({ ModeThreshold: () => null }));
vi.mock("@/components/stash-scan/screenshot-overlay", () => ({
  ScreenshotOverlay: () => null,
  OverlayLegend: () => null,
  CellPreview: () => null,
}));
vi.mock("@/lib/stash-scan/prepare-screenshot", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/stash-scan/prepare-screenshot")
  >()),
  prepareScreenshot: async (file: File) => file,
}));

function SeedScan({ confidence = "high" }: { confidence?: "high" | "low" }) {
  const store = useSharedStashScanStore();
  return (
    <button
      onClick={() => {
        store.setSession({
          images: [{ id: "test", url: "/test.png" }],
          results: [
            {
              width: 100,
              height: 50,
              pitch: 50,
              cells: [0, 1].map((x) => ({
                x: x * 50,
                y: 0,
                width: 50,
                height: 50,
                slotsWide: 1,
                slotsHigh: 1,
                empty: false,
                confidence,
                matches: [
                  {
                    itemId: "test-item",
                    shortName: "Test",
                    rotated: false,
                    score: 1,
                  },
                ],
              })),
            },
          ],
        });
        store.setAssignments({ "0:0": "test-item", "0:1": "test-item" });
      }}
    >
      Seed scan
    </button>
  );
}
function renderScan(confidence?: "high" | "low") {
  render(
    <StashScanStoreProvider>
      <SeedScan confidence={confidence} />
      <ScanWithCommit />
    </StashScanStoreProvider>,
  );
  fireEvent.click(screen.getByText("Seed scan"));
}
Element.prototype.scrollIntoView = vi.fn();
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("route stash handoff", () => {
  it("retries only failed screenshots without losing the successful scan", async () => {
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL() {
          return "blob:test";
        }
        static revokeObjectURL() {}
      },
    );
    const uploadedNames: string[] = [];
    // The item sits elsewhere in the second shot: another copy of it.
    const responseFor = (name: string) => ({
      images: [
        {
          width: 50,
          height: 50,
          pitch: 50,
          cells: [
            {
              x: name === "retry.png" ? 200 : 0,
              y: 0,
              width: 50,
              height: 50,
              slotsWide: 1,
              slotsHigh: 1,
              empty: false,
              confidence: "high",
              matches: [
                {
                  itemId: "test-item",
                  shortName: "Test",
                  rotated: false,
                  score: 1,
                },
              ],
            },
          ],
        },
      ],
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init: RequestInit) => {
        const file = (init.body as FormData).get("images") as File;
        uploadedNames.push(file.name);
        if (
          file.name === "retry.png" &&
          uploadedNames.filter((name) => name === file.name).length === 1
        ) {
          return new Response(
            JSON.stringify({ error: "Temporary scan failure" }),
            { status: 503 },
          );
        }
        return new Response(JSON.stringify(responseFor(file.name)));
      }),
    );
    const { container } = render(
      <StashScanStoreProvider>
        <ScanWithCommit />
      </StashScanStoreProvider>,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: {
        files: [
          new File(["test"], "success.png", { type: "image/png" }),
          new File(["test"], "retry.png", { type: "image/png" }),
        ],
      },
    });
    // Scanning starts by itself.
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry failed screenshots" }),
    );
    await screen.findAllByText("Screenshot {number}");
    expect(uploadedNames).toEqual(["success.png", "retry.png", "retry.png"]);
    fireEvent.click(
      screen.getByRole("button", { name: "Use this combo" }),
    );
    const inventory = JSON.parse(localStorage.getItem("stashInventory")!);
    expect(inventory.screenshots).toBe(2);
    expect(inventory.items["test-item"].count).toBe(2);
  });
  it("saves inventory and source before navigating from the single completion action", () => {
    push.mockImplementation(() => {
      expect(
        JSON.parse(localStorage.getItem("stashInventory")!).items["test-item"]
          .count,
      ).toBe(2);
      expect(localStorage.getItem("autoSelectSource")).toBe("stash");
      expect(
        JSON.parse(localStorage.getItem(SELECTED_ITEM_IDS_STORAGE_KEY)!),
      ).toEqual(["test-item", "test-item", null, null, null]);
    });
    renderScan();
    const commits = screen.getAllByRole("button", {
      name: "Use this combo",
    });
    expect(commits).toHaveLength(1);
    fireEvent.click(commits[0]);
    expect(push).toHaveBeenCalledWith("/");
  });
  it("shows the combo first and keeps review optional", () => {
    renderScan("low");
    expect(
      screen.getByText("Put these {count} items in the circle"),
    ).toBeTruthy();
    expect(
      screen.queryByRole("combobox", { name: "Search all items" }),
    ).toBeNull();
    // The only matches are unsure ones: use them, but offer a look at each.
    expect(screen.getAllByRole("button", { name: "Check" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Use this combo" }));
    expect(
      JSON.parse(localStorage.getItem("stashInventory")!).items["test-item"],
    ).toMatchObject({ count: 2, needsReview: true });
    expect(push).toHaveBeenCalledWith("/");
  });
  it("returns to the combo after checking one of its items", () => {
    renderScan("low");
    fireEvent.click(screen.getAllByRole("button", { name: "Check" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Confirm {item}" }));
    expect(screen.getByRole("button", { name: "Use this combo" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Check" })).toHaveLength(1);
  });
  it("returns to the combo after accepting every suggestion", () => {
    renderScan("low");
    fireEvent.click(
      screen.getByRole("button", { name: "Check unsure items ({count})" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Accept {count} remaining suggestions" }),
    );
    expect(screen.getByRole("button", { name: "Use this combo" })).toBeTruthy();
    // Accepting is not checking: a look at each is still offered.
    expect(screen.getAllByRole("button", { name: "Check" })).toHaveLength(2);
  });
  it("keeps corrections when switching views and returns to the combo when done", () => {
    renderScan("low");
    const review = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Check unsure items ({count})" }),
      );
    const back = () =>
      fireEvent.click(screen.getByRole("button", { name: "Back to your combo" }));
    review();
    fireEvent.click(screen.getByRole("button", { name: "Confirm {item}" }));
    back();
    fireEvent.click(
      screen.getByRole("button", { name: "See all {count} items" }),
    );
    expect(
      screen.getByRole("searchbox", { name: "Search detected items" }),
    ).toBeTruthy();
    back();
    review();
    // The last match still needs a decision; changing views did not accept it.
    expect(
      screen.getByRole("combobox", { name: "Search all items" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm {item}" }));
    expect(screen.getByRole("button", { name: "Use this combo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Check unsure items ({count})" }),
    ).toBeNull();
  });
  it("keeps a skipped final match unresolved and lets review resume", () => {
    renderScan("low");
    const review = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Check unsure items ({count})" }),
      );
    review();
    fireEvent.click(screen.getByRole("button", { name: "Confirm {item}" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip this cell" }));
    expect(screen.getByRole("button", { name: "Use this combo" })).toBeTruthy();
    review();
    expect(screen.getByRole("button", { name: "Confirm {item}" })).toBeTruthy();
  });
  it("shows what each item adds to the combo", () => {
    renderScan();
    const row = screen.getAllByRole("listitem")[0];
    expect(row.textContent).toMatch(/Base value ₽[\d,.]+/);
  });
  it("plans without an item the player wants to keep", async () => {
    renderScan();
    fireEvent.click(screen.getAllByRole("button", { name: "Keep {item}" })[0]);
    // Says it's working, and can't be used, until the next combo is there.
    expect(
      screen.getByRole("button", { name: "Use this combo" }),
    ).toHaveProperty("disabled", true);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Use this combo" }),
      ).toBeNull(),
    );
  });
  it("updates an existing stash and switches back from market to stash", () => {
    localStorage.setItem(
      "stashInventory",
      JSON.stringify({
        version: 1,
        gameMode: "pvp",
        scannedAt: 1,
        screenshots: 1,
        items: {},
      }),
    );
    localStorage.setItem("autoSelectSource", "market");
    renderScan();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Use this combo" })[0],
    );
    expect(localStorage.getItem("autoSelectSource")).toBe("stash");
    expect(push).toHaveBeenCalledWith("/");
  });
  it("saves an unreachable stash, warns and preserves the current calculator slots", () => {
    localStorage.setItem("userThreshold", "900000");
    localStorage.setItem(
      SELECTED_ITEM_IDS_STORAGE_KEY,
      JSON.stringify(["existing", null, null, null, null]),
    );
    renderScan();
    fireEvent.click(screen.getByRole("button", { name: "Save stash" }));
    expect(
      JSON.parse(localStorage.getItem("stashInventory")!).items["test-item"]
        .count,
    ).toBe(2);
    expect(
      JSON.parse(localStorage.getItem(SELECTED_ITEM_IDS_STORAGE_KEY)!)[0],
    ).toBe("existing");
    expect(warning).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/");
  });
  it("loads the demo plan into the calculator without saving a stash", async () => {
    localStorage.clear();
    const cells = [0, 1].map((x) => ({
      x: x * 50,
      y: 0,
      width: 50,
      height: 50,
      slotsWide: 1,
      slotsHigh: 1,
      empty: false,
      confidence: "high",
      matches: [
        { itemId: "test-item", shortName: "Test", rotated: false, score: 1 },
      ],
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              available: true,
              imageUrl: "/demo.png",
              images: [{ width: 100, height: 50, pitch: 50, cells }],
            }),
          ),
      ),
    );
    render(
      <StashScanStoreProvider>
        <ScanWithCommit demo />
      </StashScanStoreProvider>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Use this combo" }),
    );
    expect(
      JSON.parse(localStorage.getItem(SELECTED_ITEM_IDS_STORAGE_KEY)!),
    ).toEqual(["test-item", "test-item", null, null, null]);
    expect(
      JSON.parse(localStorage.getItem("stashInventory") ?? "null"),
    ).toBeNull();
    expect(push).toHaveBeenCalledWith("/");
    vi.unstubAllGlobals();
  });
});
