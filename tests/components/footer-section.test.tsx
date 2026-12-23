import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FooterSection } from "@/components/app/footer-section";
import { LanguageProvider } from "@/contexts/language-context";

afterEach(cleanup);

describe("footer section", () => {
  it("retains credits, links and feedback without a duplicate donation CTA", () => {
    const onFeedbackClick = vi.fn();
    render(
      <LanguageProvider>
        <FooterSection onFeedbackClick={onFeedbackClick} />
      </LanguageProvider>,
    );
    const footer = screen.getByRole("contentinfo");
    const links = within(footer);
    expect(links.getByRole("link", { name: "Tarkov.dev" })).toHaveAttribute(
      "href",
      "https://tarkov.dev/",
    );
    expect(links.getByRole("link", { name: "VeryBadSCAV" })).toHaveAttribute(
      "href",
      "https://bio.link/verybadscav",
    );
    expect(
      links.getByRole("link", { name: "Submit a recipe" }),
    ).toHaveAttribute("href", "/recipes");
    expect(links.getByText("Background by Zombiee")).toBeVisible();
    expect(links.queryByRole("link", { name: "Buy Me a Coffee" })).toBeNull();
    fireEvent.click(links.getByRole("button", { name: "Feedback" }));
    expect(onFeedbackClick).toHaveBeenCalledOnce();
  });
});
