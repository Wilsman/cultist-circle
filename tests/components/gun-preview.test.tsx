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

const show = (children: React.ReactNode) =>
  render(
    <LanguageProvider>
      <GunPreviewProvider items={[sight, rail, pk06, wooden, mp5]}>
        {children}
      </GunPreviewProvider>
    </LanguageProvider>,
  );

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

  it("does not pick the row when clicking inside the hover card", async () => {
    const pick = vi.fn();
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
