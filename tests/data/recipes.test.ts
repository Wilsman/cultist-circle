import { describe, expect, it } from "vitest";

import { tarkovRecipes } from "@/data/recipes";

describe("recipe data", () => {
  it("never shows NEW or UPDATED on an expired recipe", () => {
    for (const recipe of tarkovRecipes.filter((entry) => entry.expiredAt)) {
      expect(recipe.isNew).toBeFalsy();
      expect(recipe.isUpdated).toBeFalsy();
      expect(recipe.expiredAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
