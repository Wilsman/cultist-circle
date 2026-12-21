import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AutoSelectButton } from "@/components/auto-select-button";
import { LanguageProvider } from "@/contexts/language-context";

function button(props: { isCalculating?: boolean; hasAutoSelected?: boolean }) {
  return (
    <LanguageProvider>
      <AutoSelectButton
        isCalculating={false}
        hasAutoSelected={false}
        handleAutoPick={() => {}}
        {...props}
      />
    </LanguageProvider>
  );
}

function setDate(date: Date) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(date);
}

const presents = () => document.querySelector(".xmas-presents");

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe("AutoSelectButton presents", () => {
  it("rolls the same presents through a pick, then stops at the end of a lap", () => {
    setDate(new Date(2026, 11, 25));
    const { rerender } = render(button({}));
    const icon = presents();
    expect(icon).not.toHaveAttribute("data-rolling");

    fireEvent.click(screen.getByRole("button"));
    expect(icon).toHaveAttribute("data-rolling");
    rerender(button({ isCalculating: true }));
    rerender(button({ hasAutoSelected: true }));
    expect(presents()).toBe(icon);
    expect(icon).toHaveAttribute("data-rolling");

    fireEvent.animationIteration(icon!.querySelector(".xmas-present-a")!);
    expect(icon).not.toHaveAttribute("data-rolling");
  });

  it("keeps the dice outside the season", () => {
    setDate(new Date(2026, 9, 31));
    render(button({}));
    expect(presents()).toBeNull();
    expect(document.querySelector("#auto-select svg")).not.toBeNull();
  });
});
