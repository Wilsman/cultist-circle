import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GunPreview,
  GunPreviewButton,
  GunPreviewCard,
  GunPreviewProvider,
} from "@/components/gun-preview";
import { LanguageProvider } from "@/contexts/language-context";
import type { SimplifiedItem } from "@/types/SimplifiedItem";

const item = (
  id: string,
  name: string,
  over: Partial<SimplifiedItem> = {},
): SimplifiedItem => ({ id, name, shortName: name, basePrice: 1, ...over });
const skier = (priceRUB: number) => [
  { priceRUB, vendor: { normalizedName: "skier", minTraderLevel: 1 } },
];

const sight = item("sight", "BelOMO PK-06 reflex sight", {
  shortName: "PK-06",
});
const rail = item("rail", "Rail");
const pk06 = item("pk06", "ADAR 2-15 5.56x45 carbine PK-06", {
  buyFor: skier(137_285),
  parts: ["sight", "rail", "rail"],
});
const wooden = item("wood", "ADAR 2-15 5.56x45 carbine Default", {
  buyFor: skier(56_765),
  parts: ["rail"],
});
const mp5 = item("mp5", "MP5", { parts: ["rail"] });
const plainSd = "HK MP5 9x19 submachine gun (Navy 3 Round Burst) SD";
const mechanic = [
  { priceRUB: 117_725, vendor: { normalizedName: "mechanic", minTraderLevel: 1 } },
];
const sdPro = item("sdpro", `${plainSd} (Aimpoint PRO)`, {
  buyFor: mechanic,
  parts: ["rail"],
});
const sd = item("sd", plainSd, { buyFor: skier(124_081), parts: ["rail"] });

const show = (children: React.ReactNode) =>
  render(
    <LanguageProvider>
      <GunPreviewProvider items={[sight, rail, pk06, wooden, mp5, sdPro, sd]}>
        {children}
      </GunPreviewProvider>
    </LanguageProvider>,
  );

const stubClipboard = () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
};

describe("gun preview", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the trader, every part and the gun it gets mistaken for", () => {
    const { container } = show(<GunPreviewCard item={pk06} />);
    expect(screen.getByText("Skier LL1 · ₽137,285")).toBeInTheDocument();
    expect(screen.getByText("Skier LL1 · ₽56,765")).toBeInTheDocument();
    expect(screen.getByText("Comes with 3 parts")).toBeInTheDocument();
    expect(screen.getByText("Rail ×2")).toBeInTheDocument();
    expect(container.textContent).toMatch(/This one.*Not this one/);
  });

  it("marks the lookalike as the wrong gun", () => {
    const { container } = show(<GunPreviewCard item={wooden} />);
    expect(container.textContent).toMatch(/Not this one.*This one/);
  });

  it("links the quest and doesn't compare the two MP5 SDs", () => {
    show(<GunPreviewCard item={sdPro} />);
    expect(screen.getByText("Mechanic LL1 · ₽117,725")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Power of Persuasion" }),
    ).toHaveAttribute("href", "https://tarkov.dev/task/power-of-persuasion");
    expect(screen.queryByText("Not this one")).toBeNull();
    expect(screen.queryByText(/The barter one has no sight/)).toBeNull();
  });

  it("has no verdict for a gun without a lookalike", () => {
    show(<GunPreviewCard item={mp5} />);
    expect(screen.queryByText("This one")).toBeNull();
  });

  it("names a part when the mouse is over it", () => {
    const { container } = show(<GunPreviewCard item={pk06} />);
    expect(
      screen.getByText("Hover over a part to see what it is"),
    ).toBeInTheDocument();
    fireEvent.pointerEnter(
      screen.getByRole("button", { name: "BelOMO PK-06 reflex sight" }),
    );
    expect(container.querySelector("[data-shown-part]")).toHaveTextContent(
      "BelOMO PK-06 reflex sight",
    );
  });

  it("copies a part's name when it's clicked", () => {
    const writeText = stubClipboard();
    show(<GunPreviewCard item={pk06} />);
    fireEvent.click(
      screen.getByRole("button", { name: "BelOMO PK-06 reflex sight" }),
    );
    expect(writeText).toHaveBeenCalledWith("BelOMO PK-06 reflex sight");
  });

  it("does not pick the row when clicking inside the hover card", async () => {
    const pick = vi.fn();
    stubClipboard();
    show(
      <div onClick={pick}>
        <GunPreview item={pk06}>
          <i data-testid="picture" />
        </GunPreview>
      </div>,
    );
    fireEvent.pointerEnter(screen.getByTestId("picture").parentElement!);
    fireEvent.click(
      await screen.findByRole("button", { name: "BelOMO PK-06 reflex sight" }),
    );
    expect(pick).not.toHaveBeenCalled();
  });

  it("opens from a button on touch screens without picking the row", () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const pick = vi.fn();
    show(
      <div onClick={pick}>
        <GunPreviewButton item={pk06} />
      </div>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "What this gun looks like" }),
    );
    expect(
      screen.getByText("Tap a part to see what it is"),
    ).toBeInTheDocument();
    expect(pick).not.toHaveBeenCalled();
  });
});
