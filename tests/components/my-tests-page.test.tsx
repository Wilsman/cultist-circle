import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MyTestsPage } from "@/components/base-value-lab/my-tests-page";
import { LanguageProvider } from "@/contexts/language-context";

vi.mock("@/hooks/use-account", () => ({
  useAccount: () => ({
    user: { username: "demo", trusted: false },
    checked: true,
  }),
  checkAccount: () => {},
  loginUrl: () => "",
}));
vi.mock("@/hooks/use-tarkov-api", () => ({
  fetchMinimalTarkovData: async () => [],
}));

const id = "00000000-0000-4000-8000-000000000001";
const test = {
  id,
  mode: "pve",
  createdAt: "2026-01-01T00:00:00Z",
  entries: [{ subjectId: "key", qty: 1 }],
  fillers: [{ name: "Old junk", baseValue: 100, qty: 2 }],
  timer: "8h",
};
const mine = (over = {}) => [
  {
    id,
    test,
    status: "approved",
    sentAt: "2026-01-01T00:00:00Z",
    editedAt: null,
    withdrawn: false,
    ...over,
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("edits a test with what was sent filled in, then undoes it", async () => {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.includes("view=mine"))
        return Response.json({
          success: true,
          data: {
            subjects: [
              { id: "key", mode: "pve", name: "Some key", kind: "other" },
            ],
            tests: [],
          },
        });
      if (!init?.body) return Response.json({ data: mine() });
      const body = JSON.parse(String(init.body));
      posts.push(body);
      return Response.json({
        data: mine(
          body.action === "edit" ? { status: "pending" } : { withdrawn: true },
        ),
      });
    }),
  );
  render(<MyTestsPage />, { wrapper: LanguageProvider });

  fireEvent.click(
    await screen.findByRole("button", { name: "Edit LAB-00000000" }),
  );
  expect(screen.getByText(/We check the test again/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "12h" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Waiting for review")).toBeInTheDocument();
  expect(posts[0]).toEqual({
    id,
    action: "edit",
    test: {
      entries: test.entries,
      fillers: test.fillers,
      timer: "12h",
      notes: "",
    },
  });
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();

  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Undo LAB-00000000" }),
    ).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Undo LAB-00000000" }));
  expect(
    await screen.findByRole("button", { name: "Put back LAB-00000000" }),
  ).toBeInTheDocument();
  expect(posts[1]).toEqual({ id, action: "withdraw" });
});
