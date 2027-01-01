import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FuelProgress } from "@/components/fuel-progress";
import { LanguageProvider } from "@/contexts/language-context";

function renderWith(response: () => Promise<Response>) {
  const fetchMock = vi.fn(response);
  vi.stubGlobal("fetch", fetchMock);
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <LanguageProvider>
        <FuelProgress message="Flea closed" fallback={<p>No fuel count</p>} />
      </LanguageProvider>
    </SWRConfig>,
  );
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("FuelProgress", () => {
  it("keeps the details out of the way until the bar is opened", async () => {
    renderWith(async () =>
      Response.json({
        goal: 8_000_000,
        current: { at: 0, liters: 942_293 },
        estimate: { goalAt: 1_799_795_113 },
      }),
    );

    const bar = await screen.findByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("11.7");
    expect(screen.queryByText(/942,293 of 8,000,000/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Flea closed" }));
    expect(screen.getByText("Flea closed")).toBeTruthy();
    expect(
      screen.getByText(/942,293 of 8,000,000 liters \(11\.7%\)/),
    ).toBeTruthy();
    expect(screen.getByText(/the goal is reached around/)).toBeTruthy();
  });

  it("does not say 100% just before the goal, and drops the date without an estimate", async () => {
    renderWith(async () =>
      Response.json({
        goal: 8_000_000,
        current: { at: 0, liters: 7_999_999 },
        estimate: null,
      }),
    );

    expect(
      (await screen.findByRole("progressbar")).getAttribute("aria-valuenow"),
    ).toBe("99.9");
    fireEvent.click(screen.getByRole("button", { name: "Flea closed" }));
    expect(screen.queryByText(/the goal is reached around/)).toBeNull();
  });

  it("shows the plain notice when the counter can't be read", async () => {
    const fetchMock = renderWith(async () => new Response("", { status: 500 }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(await screen.findByText("No fuel count")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
