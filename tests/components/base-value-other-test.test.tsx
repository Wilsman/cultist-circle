import {
  cleanup,
  fireEvent,
  render as renderBare,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OtherTestForm } from "@/components/base-value-lab/other-test-form";
import { LanguageProvider } from "@/contexts/language-context";
import type { MinimalItem } from "@/hooks/use-tarkov-api";
import type { Subject } from "@/lib/base-value-lab";

const render = (ui: React.ReactElement) =>
  renderBare(ui, { wrapper: LanguageProvider });

const subject = (over: Partial<Subject> & { id: string }): Subject => ({
  mode: "pve",
  name: over.id,
  kind: "other",
  owned: 1,
  ...over,
});

const subjects: Subject[] = [
  subject({
    id: "mp5-default",
    kind: "weapon",
    name: "HK MP5 9x19 submachine gun (Navy 3 Round Burst) Default",
    itemId: "59411aa786f7747aeb37f9a5",
    durability: 100,
  } as Partial<Subject> & { id: string }),
  subject({ id: "key", name: "Some key" }),
];

const item = (id: string, name: string, basePrice: number): MinimalItem =>
  ({
    id,
    name,
    shortName: name,
    basePrice,
    categories: [],
    sellFor: [],
    buyFor: [],
  }) as unknown as MinimalItem;

const items = [
  item("675a0288c3102563bd01c9c3", "Arena advertisement poster", 35_000),
  item("5a7afa25e899ef00135e31b0", "Glock Polymer80 PS9 pistol slide", 14_122),
];

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("OtherTestForm", () => {
  it("sends exactly what the tester says they put in the circle", async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(
      <OtherTestForm
        subjects={subjects}
        items={items}
        sending={false}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "I did a different test" }),
    );
    const send = screen.getByRole("button", { name: "Send result" });
    expect(send).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Add a tested item/ }));
    // Guns are labelled with their version so testers can tell them apart.
    expect(
      screen.getByRole("option", {
        name: "HK MP5 (Navy 3 Round Burst) (Default)",
      }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search for an item"), {
      target: { value: "poster" },
    });
    fireEvent.click(screen.getByText("Arena advertisement poster"));
    fireEvent.change(screen.getByLabelText("Search for an item"), {
      target: { value: "ps9" },
    });
    fireEvent.click(screen.getByText("Glock Polymer80 PS9 pistol slide"));

    fireEvent.click(screen.getByRole("button", { name: "8h" }));
    expect(send).toBeEnabled();
    fireEvent.click(send);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      entries: [{ subjectId: "mp5-default", qty: 1 }],
      fillers: [
        {
          itemId: "675a0288c3102563bd01c9c3",
          name: "Arena advertisement poster",
          baseValue: 35_000,
          qty: 1,
        },
        {
          itemId: "5a7afa25e899ef00135e31b0",
          name: "Glock Polymer80 PS9 pistol slide",
          baseValue: 14_122,
          qty: 1,
        },
      ],
      timer: "8h",
      notes: "",
    });
    // A saved test closes the form again.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "I did a different test" }),
      ).toBeInTheDocument(),
    );
  });

  it("keeps what was typed when the result could not be saved", async () => {
    const onSubmit = vi.fn().mockResolvedValue(false);
    render(
      <OtherTestForm
        subjects={subjects}
        items={items}
        sending={false}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "I did a different test" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Add a tested item/ }));
    fireEvent.click(screen.getByRole("button", { name: "6h" }));
    fireEvent.click(screen.getByRole("button", { name: "Send result" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Send result" })).toBeEnabled();
    expect(screen.getByLabelText("Item")).toBeInTheDocument();
  });

  it("only says an amulet was used when the tester picks it here", async () => {
    // Set in the calculator, which must not leak into a test.
    localStorage.setItem(
      "sacrificeBonusSettings",
      '{"itemId":"sacred-amulet","hideoutLevel":16}',
    );
    const onSubmit = vi.fn().mockResolvedValue(false);
    render(
      <OtherTestForm
        subjects={subjects}
        items={items}
        sending={false}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "I did a different test" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Add a tested item/ }));
    fireEvent.click(screen.getByRole("button", { name: "14h" }));
    const send = screen.getByRole("button", { name: "Send result" });
    fireEvent.click(send);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("amuletLevel");

    fireEvent.click(screen.getByRole("button", { name: /current bonus 0%/ }));
    fireEvent.click(screen.getByRole("button", { name: "Choose bonus item" }));
    fireEvent.click(screen.getByRole("button", { name: /Sacred Amulet/ }));
    expect(
      await screen.findByRole("button", { name: /current bonus 17.4%/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send result" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect(onSubmit.mock.calls[1][0]).toMatchObject({ amuletLevel: 16 });
  });

  it("adds a trader's gun with a part taken off", async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    const catalog = new Map([
      [
        "gun",
        {
          id: "gun",
          basePrice: 10,
          gun: true,
          slots: [
            { name: "mod_scope", allowed: ["sight"] },
            { name: "mod_stock", allowed: ["stock"] },
          ],
        },
      ],
      ["sight", { id: "sight", basePrice: 5 }],
      ["stock", { id: "stock", basePrice: 3 }],
      [
        "preset",
        { id: "preset", basePrice: 20, contains: ["gun", "sight", "stock"] },
      ],
    ]);
    render(
      <OtherTestForm
        subjects={subjects}
        items={[
          item("gun", "ADAR 2-15 5.56x45 carbine", 10),
          item("preset", "ADAR 2-15 5.56x45 carbine PK-06", 20),
          item("sight", "PK-06 sight", 5),
          item("stock", "Some stock", 3),
        ]}
        sending={false}
        builder={{ catalog, mode: "pve" }}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "I did a different test" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Another gun or custom build" }),
    );
    fireEvent.change(screen.getByLabelText("Search for a gun"), {
      target: { value: "adar pk-06" },
    });
    fireEvent.click(screen.getByText("ADAR 2-15 5.56x45 carbine PK-06"));
    expect(screen.getByText("Preset")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Take off PK-06 sight" }),
    );
    expect(screen.getByText("Custom build")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use this gun" }));
    fireEvent.click(screen.getByRole("button", { name: "6h" }));
    fireEvent.click(screen.getByRole("button", { name: "Send result" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const sent = onSubmit.mock.calls[0][0];
    expect(sent.newSubjects).toHaveLength(1);
    expect(sent.newSubjects[0]).toMatchObject({
      itemId: "gun",
      build: { gunValue: 10, mods: [{ itemId: "stock", count: 1 }] },
    });
    expect(sent.entries).toEqual([
      { subjectId: sent.newSubjects[0].id, qty: 1 },
    ]);
  });
});
