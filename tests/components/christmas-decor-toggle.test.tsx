import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChristmasDecorToggle } from "@/components/christmas-decor-toggle";
import { TitleSnow } from "@/components/christmas-decor";
import { LanguageProvider } from "@/contexts/language-context";

function renderToggle() {
  return render(
    <LanguageProvider>
      <ChristmasDecorToggle />
      <div data-testid="title">
        <TitleSnow />
      </div>
    </LanguageProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe("ChristmasDecorToggle", () => {
  it("is on by default in season and turns the snow off when switched off", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 25));
    renderToggle();

    const toggle = screen.getByRole("switch", { name: /snow & lights/i });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("title").querySelector("svg")).not.toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(localStorage.getItem("christmas-decor-enabled")).toBe("false");
    expect(screen.getByTestId("title").querySelector("svg")).toBeNull();
  });

  it("is hidden outside the season", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 31));
    renderToggle();

    expect(screen.queryByRole("switch", { name: /snow & lights/i })).toBeNull();
    expect(screen.getByTestId("title").querySelector("svg")).toBeNull();
  });
});
