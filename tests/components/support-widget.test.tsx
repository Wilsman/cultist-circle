import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupportWidget } from "@/components/support-widget";
import { LanguageProvider } from "@/contexts/language-context";

const HIDE_KEY = "cultist_support_hidden_until";
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => localStorage.removeItem(HIDE_KEY));
afterEach(() => {
  cleanup();
  localStorage.removeItem(HIDE_KEY);
  vi.useRealTimers();
});

function renderComponent() {
  render(
    <LanguageProvider>
      <SupportWidget />
      <button>Outside</button>
    </LanguageProvider>,
  );
}

function renderWidget() {
  renderComponent();
  return screen.getByRole("button", { name: "Support" });
}

describe("SupportWidget", () => {
  it("hides for exactly 24 hours, including after remount, then returns closed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
    const trigger = renderWidget();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Hide for 24 hours" }));
    expect(screen.queryByRole("button", { name: "Support" })).toBeNull();
    expect(Number(localStorage.getItem(HIDE_KEY))).toBe(Date.now() + DAY);

    cleanup();
    renderComponent();
    expect(screen.queryByRole("button", { name: "Support" })).toBeNull();
    act(() => vi.advanceTimersByTime(DAY - 1));
    expect(screen.queryByRole("button", { name: "Support" })).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("button", { name: "Support" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("ignores expired or invalid dismissals and responds to another tab", () => {
    localStorage.setItem(HIDE_KEY, String(Date.now() - 1));
    const trigger = renderWidget();
    expect(trigger).toBeVisible();
    localStorage.setItem(HIDE_KEY, String(Date.now() + DAY));
    fireEvent(window, new StorageEvent("storage", { key: HIDE_KEY }));
    expect(screen.queryByRole("button", { name: "Support" })).toBeNull();

    localStorage.setItem(HIDE_KEY, "invalid");
    fireEvent(window, new StorageEvent("storage", { key: HIDE_KEY }));
    expect(screen.getByRole("button", { name: "Support" })).toBeVisible();
  });

  it("opens on mouse hover and closes when leaving", () => {
    const trigger = renderWidget();
    const enter = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(enter, "pointerType", { value: "mouse" });
    fireEvent(trigger, enter);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Support")).toHaveLength(1);
    expect(screen.getByText("Help keep Cultist Circle running.")).toBeVisible();
    expect(screen.queryByText("Support Me")).toBeNull();
    const kofi = screen.getByRole("link", { name: "Support via Ko-fi" });
    const bmc = screen.getByRole("link", { name: "Buy Me a Coffee" });
    expect(kofi).toHaveAttribute("href", "https://ko-fi.com/wilsman77");
    expect(bmc).toHaveAttribute(
      "href",
      "https://www.buymeacoffee.com/wilsman77",
    );
    for (const link of [kofi, bmc]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }

    trigger.focus();
    expect(trigger).toHaveFocus();
    const leave = new MouseEvent("pointerout", { bubbles: true });
    Object.defineProperty(leave, "pointerType", { value: "mouse" });
    fireEvent(trigger, leave);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the disclosure open when moving from the trigger to either link", () => {
    const trigger = renderWidget();
    const enter = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(enter, "pointerType", { value: "mouse" });
    fireEvent(trigger, enter);

    const kofi = screen.getByRole("link", { name: "Support via Ko-fi" });
    const bmc = screen.getByRole("link", { name: "Buy Me a Coffee" });

    for (const [from, to] of [
      [trigger, kofi],
      [kofi, bmc],
    ]) {
      const move = new MouseEvent("pointerout", {
        bubbles: true,
        relatedTarget: to,
      });
      Object.defineProperty(move, "pointerType", { value: "mouse" });
      fireEvent(from, move);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
    }

    const leave = new MouseEvent("pointerout", {
      bubbles: true,
      relatedTarget: screen.getByRole("button", { name: "Outside" }),
    });
    Object.defineProperty(leave, "pointerType", { value: "mouse" });
    fireEvent(bmc, leave);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("ignores mouse clicks while hovering instead of toggling closed", () => {
    const trigger = renderWidget();
    const enter = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(enter, "pointerType", { value: "mouse" });
    fireEvent(trigger, enter);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const down = new MouseEvent("pointerdown", { bubbles: true });
    Object.defineProperty(down, "pointerType", { value: "mouse" });
    fireEvent(trigger, down);
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const leave = new MouseEvent("pointerout", { bubbles: true });
    Object.defineProperty(leave, "pointerType", { value: "mouse" });
    fireEvent(trigger, leave);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("supports touch activation and dismissal outside the widget", () => {
    const trigger = renderWidget();
    const enter = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(enter, "pointerType", { value: "touch" });
    fireEvent(trigger, enter);
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    const down = new MouseEvent("pointerdown", { bubbles: true });
    Object.defineProperty(down, "pointerType", { value: "touch" });
    fireEvent(trigger, down);
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("stays open when clicking panel text, but closes when focus moves outside", () => {
    const trigger = renderWidget();
    fireEvent.click(trigger, { detail: 0 });
    act(() => trigger.focus());

    // Pressing non-focusable content blurs the trigger with no relatedTarget.
    fireEvent.pointerDown(screen.getByText("Help keep Cultist Circle running."));
    act(() => trigger.blur());
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    act(() => trigger.focus());
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("dismisses with Escape and returns focus to the trigger", () => {
    const trigger = renderWidget();
    fireEvent.click(trigger);
    const link = screen.getByRole("link", { name: "Support via Ko-fi" });
    link.focus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("link", { name: "Support via Ko-fi" }),
    ).toBeNull();
  });
});

it("does not take keyboard focus away when the mouse leaves", () => {
  const trigger = renderWidget();
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(trigger, { detail: 0 });
  const link = screen.getByRole("link", { name: "Support via Ko-fi" });
  link.focus();
  const leave = new MouseEvent("pointerout", {
    bubbles: true,
    relatedTarget: screen.getByRole("button", { name: "Outside" }),
  });
  Object.defineProperty(leave, "pointerType", { value: "mouse" });
  fireEvent(link, leave);
  expect(link).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "true");
});

it("honors dismissal when writing local storage fails", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  const trigger = renderWidget();
  const write = vi
    .spyOn(window.localStorage, "setItem")
    .mockImplementation(() => {
      throw new Error("storage unavailable");
    });
  fireEvent.click(trigger, { detail: 0 });
  fireEvent.click(screen.getByRole("button", { name: "Hide for 24 hours" }));
  expect(screen.queryByRole("button", { name: "Support" })).toBeNull();
  expect(write).toHaveBeenCalledWith(HIDE_KEY, String(Date.now() + DAY));
  expect(window.localStorage.getItem(HIDE_KEY)).toBeNull();
  write.mockRestore();
  act(() => vi.advanceTimersByTime(DAY));
  expect(screen.getByRole("button", { name: "Support" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

it("keeps the localized German label inside a flexible wrapping box", () => {
  localStorage.setItem("language", "de");
  renderComponent();
  const trigger = screen.getByRole("button", { name: "Unterstützen" });
  const label = screen.getByText("Unterstützen");
  expect(label).toHaveClass("min-w-0", "flex-1", "[overflow-wrap:anywhere]");
  fireEvent.click(trigger, { detail: 0 });
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(label).toBeVisible();
});
