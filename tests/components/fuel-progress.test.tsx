import { render, screen, waitFor } from "@testing-library/react";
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
        <FuelProgress />
      </LanguageProvider>
    </SWRConfig>,
  );
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("FuelProgress", () => {
  it("shows the fuel collected and when the goal is reached", async () => {
    renderWith(async () =>
      Response.json({
        goal: 8_000_000,
        current: { at: 0, liters: 942_293 },
        estimate: { goalAt: 1_799_795_113 },
      }),
    );

    const bar = await screen.findByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("11.7");
    // The counter runs up to the total.
    expect(
      await screen.findByText(
        /942,293 of 8,000,000 liters \(11\.7%\)/,
        undefined,
        { timeout: 4000 },
      ),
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
    expect(screen.queryByText(/the goal is reached around/)).toBeNull();
  });

  it("shows nothing when the counter can't be read", async () => {
    const fetchMock = renderWith(async () => new Response("", { status: 500 }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
