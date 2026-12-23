import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import AdBanner from "@/components/ad-banner";
import { AdRail } from "@/components/ad-rail";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("ad rail layout", () => {
  it.each(["left", "right"] as const)(
    "preserves the production %s rail and exact ad size",
    (side) => {
      const { container } = render(<AdRail side={side} showFrom="xl:flex" />);
      const rail = container.querySelector("aside")!;
      const ad = rail.querySelector("ins")!;
      expect(rail).toHaveClass("hidden", "min-w-[160px]", "xl:flex");
      expect(ad.parentElement).toHaveClass("w-[160px]", "h-[600px]");
      expect(ad).toHaveStyle({ width: "160px", height: "600px" });
      expect(ad).toHaveAttribute("class", "adsbygoogle");
      expect(ad).toHaveAttribute(
        "data-ad-slot",
        side === "left" ? "8054114711" : "5427951374",
      );
    },
  );

  it("reserves the original size without requesting a live ad in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubGlobal("adsbygoogle", []);
    const { container } = render(
      <AdBanner dataAdSlot="test" size={{ width: 160, height: 600 }} />,
    );
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
    expect(container.querySelector("[data-ad-preview-slot=test]")).toHaveStyle({
      width: "160px",
      height: "600px",
    });
    expect(window.adsbygoogle).toHaveLength(0);
  });
});
