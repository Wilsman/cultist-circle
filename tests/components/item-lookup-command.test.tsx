import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockItemLookupPalette({ open }: { open: boolean }) {
      return open ? <div role="dialog" aria-label="Item lookup" /> : null;
    },
}));

import { ItemLookupCommand } from "@/components/item-lookup-command";

describe("ItemLookupCommand shortcuts", () => {
  it("leaves / to the page instead of opening the lookup", () => {
    render(<ItemLookupCommand />);

    const event = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores autofill keydown events that have no key", () => {
    render(<ItemLookupCommand />);

    const event = new Event("keydown", { bubbles: true });
    const onError = vi.fn((error: ErrorEvent) => error.preventDefault());
    window.addEventListener("error", onError);
    window.dispatchEvent(event);
    window.removeEventListener("error", onError);

    expect(onError).not.toHaveBeenCalled();
  });

  it("opens the lookup with Ctrl+K", () => {
    render(<ItemLookupCommand />);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(
      screen.getByRole("dialog", { name: "Item lookup" }),
    ).toBeInTheDocument();
  });
});
