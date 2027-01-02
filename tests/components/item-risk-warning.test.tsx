import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ItemRiskWarning } from "@/components/item-risk-warning";
import { LanguageProvider } from "@/contexts/language-context";
import { CATEGORY_ID_BY_NAME } from "@/config/item-categories";
import type { SimplifiedItem } from "@/types/SimplifiedItem";

const item = (partial: Partial<SimplifiedItem>): SimplifiedItem => ({
  id: partial.name ?? "item",
  name: "Item",
  shortName: "",
  basePrice: 1000,
  categories: [],
  ...partial,
});

const renderCard = (items: SimplifiedItem[], verified = false) =>
  render(
    <LanguageProvider>
      <ItemRiskWarning selectedItems={items} verified={verified} />
    </LanguageProvider>,
  );

describe("ItemRiskWarning", () => {
  it("renders nothing for ordinary items", () => {
    const { container } = renderCard([item({ name: "Golden rooster" })]);
    expect(container).toBeEmptyDOMElement();
  });

  it("doesn't doubt the gear in a verified combo", () => {
    const gun = { name: "MP5 SD", categories: [CATEGORY_ID_BY_NAME.get("Weapon")!] };
    const { container } = renderCard([item(gun)], true);
    expect(container).toBeEmptyDOMElement();
  });

  it("says how to use a tested gun instead of warning about it", () => {
    renderCard([item({ name: "ADAR", testedMinimum: true })]);
    expect(
      screen.getByText("Use these guns exactly as sold"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("These items may not give the expected result"),
    ).toBeNull();
  });

  it("names the exact ADAR and trader, and warns about the wooden one", () => {
    const note =
      "Pick the one with the PK-06 sight, not the cheaper wooden ADAR.";
    renderCard(
      [
        item({
          name: "ADAR 2-15 5.56x45 carbine PK-06",
          testedMinimum: true,
          buyFor: [
            {
              priceRUB: 137_285,
              vendor: { normalizedName: "skier", minTraderLevel: 1 },
            },
          ],
        }),
      ],
      true,
    );
    expect(
      screen.getByText("ADAR 2-15 5.56x45 carbine PK-06 (Skier LL1)"),
    ).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    cleanup();

    const weapon = CATEGORY_ID_BY_NAME.get("Weapon")!;
    renderCard([
      item({ name: "ADAR 2-15 5.56x45 carbine Default", categories: [weapon] }),
    ]);
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it("groups selected items by reason", () => {
    const { container } = renderCard([
      item({ name: "AK-74N", categories: [CATEGORY_ID_BY_NAME.get("Weapon")!] }),
      item({ name: "Dorm key", maxUses: 10 }),
      item({ name: "Factory key", maxUses: 10 }),
    ]);

    expect(
      screen.getByText("These items may not give the expected result"),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-risk="unverified-value"]'),
    ).toHaveTextContent("AK-74N");
    expect(
      container.querySelector('[data-risk="has-uses"]'),
    ).toHaveTextContent("Dorm key, Factory key");
    expect(container.querySelector('[data-risk="stack-value"]')).toBeNull();
  });
});
