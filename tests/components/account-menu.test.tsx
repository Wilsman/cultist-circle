import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const KEY = "cultist_account";
const ACCOUNT = {
  username: "example.tester",
  displayName: "Example Tester",
  avatarUrl: null,
  trusted: true,
  canReview: false,
  isOwner: false,
};

vi.mock("next/navigation", () => ({ usePathname: () => "/recipes" }));
vi.mock("@/contexts/language-context", () => {
  const t = (key: string, values: Record<string, string> = {}) =>
    key.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  return {
    useLanguage: () => ({
      t,
      language: "en",
      setLanguage: vi.fn(),
      supported: [{ code: "en", label: "English" }],
    }),
  };
});

const open = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

/** The account is remembered per page load, so each test loads it afresh. */
async function show(me: object | null = null) {
  const fetchMock = vi.fn(async (url: string) =>
    Response.json({
      success: true,
      data: url.endsWith("/me") ? me : undefined,
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  const { AccountMenu } = await import("@/components/account-menu");
  await act(async () => void render(<AccountMenu />));
  return fetchMock;
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("account menu", () => {
  test("costs a visitor who never logged in no request", async () => {
    const fetchMock = await show();
    expect(fetchMock).not.toHaveBeenCalled();
    open("Account and language");
    expect(screen.getByRole("menuitem", { name: "Help & FAQ" })).toBeTruthy();
    expect(screen.queryByText("Log out")).toBeNull();
  });

  test("opens the settings without leaving the page", async () => {
    const opened = vi.fn();
    document.addEventListener("cc:open-settings", opened, { once: true });
    await show();
    open("Account and language");
    const settings = screen.getByRole("menuitem", { name: "Settings" });
    expect(settings.getAttribute("href")).toBeNull();
    fireEvent.click(settings);
    expect(opened).toHaveBeenCalledOnce();
  });

  test("offers the login and comes back to the same page", async () => {
    window.history.replaceState(null, "", "/recipes?sort=new");
    const fetchMock = await show();
    open("Account and language");
    const link = screen.getByRole("menuitem", { name: "Log in with Discord" });
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain(
      "/auth/discord/login?return=http://localhost:3000/recipes?sort=new",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("picks up a new login and tidies the address", async () => {
    window.history.replaceState(null, "", "/?repeat=abc&login=ok");
    await show(ACCOUNT);
    await screen.findByRole("button", { name: "Your account: Example Tester" });
    expect(window.location.search).toBe("?repeat=abc");
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(ACCOUNT);
  });

  test("shows a remembered account and logs out from the menu", async () => {
    localStorage.setItem(KEY, JSON.stringify(ACCOUNT));
    const fetchMock = await show(ACCOUNT);
    open("Your account: Example Tester");
    expect(screen.getByText("@example.tester")).toBeTruthy();
    expect(screen.getByText("Trusted tester")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
    await screen.findByRole("button", { name: "Account and language" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      expect.stringContaining("/auth/me"),
      expect.stringContaining("/auth/logout"),
    ]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  test("links to the feedback for the owner only", async () => {
    localStorage.setItem(KEY, JSON.stringify(ACCOUNT));
    await show(ACCOUNT);
    open("Your account: Example Tester");
    expect(screen.queryByRole("menuitem", { name: "Feedback" })).toBeNull();
    cleanup();

    await show({ ...ACCOUNT, isOwner: true });
    open("Your account: Example Tester");
    expect(
      screen.getByRole("menuitem", { name: "Feedback" }).getAttribute("href"),
    ).toBe("/feedback");
  });

  test("forgets an account whose login ran out", async () => {
    localStorage.setItem(KEY, JSON.stringify(ACCOUNT));
    await show(null);
    await screen.findByRole("button", { name: "Account and language" });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  test("keeps the account when the server can't be reached", async () => {
    localStorage.setItem(KEY, JSON.stringify(ACCOUNT));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    vi.resetModules();
    const { AccountMenu } = await import("@/components/account-menu");
    await act(async () => void render(<AccountMenu />));
    expect(
      screen.getByRole("button", { name: "Your account: Example Tester" }),
    ).toBeTruthy();
  });
});
