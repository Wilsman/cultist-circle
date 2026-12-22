import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HeaderFestiveDecor } from "@/components/christmas-decor";
import { FESTIVE_BULBS } from "@/lib/christmas";

const WIDTH = 1000;
let headerWidth = WIDTH;
const animate = vi.fn();
let runFrame: () => void = () => {};

function pointerMove(x: number, y: number) {
  window.dispatchEvent(
    new MouseEvent("pointermove", { clientX: x, clientY: y }),
  );
  runFrame();
}

beforeEach(() => {
  headerWidth = WIDTH;
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 11, 25));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    runFrame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(14);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return this.classList.contains("xmas-snowfall")
        ? new DOMRect(0, 0, headerWidth, 250)
        : new DOMRect(-500, -500, 0, 0);
    },
  );
});

afterEach(() => {
  cleanup();
  animate.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
});

const knockedBulbs = () =>
  animate.mock.contexts.filter((el) =>
    (el as HTMLElement).hasAttribute("data-bulb"),
  );

describe("festive pointer effects", () => {
  it("contains horizontal bulb glow without clipping the vertical halo", () => {
    const { container } = render(<HeaderFestiveDecor />);
    const glow = container.querySelector(".xmas-bulb-lit");
    expect(glow?.closest(".xmas-decor")).toHaveClass(
      "overflow-x-clip",
      "-inset-x-3",
    );
    expect(glow?.closest("[data-bulb]")?.parentElement).toHaveClass(
      "inset-x-3",
    );
    expect(glow?.closest(".xmas-decor")).not.toHaveClass("overflow-hidden");
  });

  it("knocks only the bulb the mouse brushes", () => {
    const { container } = render(<HeaderFestiveDecor />);
    const x = (FESTIVE_BULBS[3].x / 100) * WIDTH;
    pointerMove(x - 5, FESTIVE_BULBS[3].y + 12);
    expect(knockedBulbs()).toEqual([
      container.querySelectorAll("[data-bulb]")[3],
    ]);
  });

  it.each([296, 336, 366, 1000])(
    "keeps a fast outward sweep inside the clipping gutter at %ipx",
    (width) => {
      headerWidth = width;
      const { container } = render(<HeaderFestiveDecor />);
      const first = container.querySelector("[data-bulb]");
      const bulb = FESTIVE_BULBS[0];
      vi.spyOn(performance, "now").mockReturnValueOnce(100).mockReturnValueOnce(108);
      pointerMove(70, bulb.y + 12);
      pointerMove(1, bulb.y + 12);

      const index = animate.mock.contexts.findIndex((el) => el === first);
      expect(index).toBeGreaterThanOrEqual(0);
      const frames = animate.mock.calls[index][0] as Keyframe[];
      const force = parseFloat(String(frames[1].rotate));
      if (width === WIDTH) {
        expect(force).toBe(52);
      } else {
        // Include the static tilt, ambient swing and furthest bulb corner.
        const angle = ((force + bulb.tilt + 5) * Math.PI) / 180;
        const reach = 7 * Math.cos(angle) + 24 * Math.sin(angle);
        expect(force).toBeGreaterThan(0);
        expect(reach).toBeLessThanOrEqual(12 + (bulb.x / 100) * width + 0.0001);
      }
    },
  );

  it("ripples through every bulb on a click, but not on a control", () => {
    render(
      <>
        <HeaderFestiveDecor />
        <button type="button">Go</button>
      </>,
    );
    const click = { bubbles: true, detail: 1, clientX: 500, clientY: 150 };
    document.querySelector("button")!.dispatchEvent(new MouseEvent("click", click));
    expect(animate).not.toHaveBeenCalled();
    document.body.dispatchEvent(new MouseEvent("click", click));
    expect(knockedBulbs()).toHaveLength(FESTIVE_BULBS.length);
  });

  it("stops reacting once removed", () => {
    const { unmount } = render(<HeaderFestiveDecor />);
    unmount();
    runFrame = () => {};
    pointerMove(500, 20);
    expect(animate).not.toHaveBeenCalled();
  });
});
