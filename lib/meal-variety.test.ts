import { describe, expect, it } from "vitest";
import { pickDinnerThemes } from "./meal-variety";

// A repeatable stand-in for Math.random.
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

describe("pickDinnerThemes", () => {
  it("gives a week a different cuisine and style of dish for every dinner", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const themes = pickDinnerThemes(7, [], seeded(seed));
      expect(new Set(themes.map((theme) => theme.cuisine)).size).toBe(7);
      expect(new Set(themes.map((theme) => theme.format)).size).toBe(7);
    }
  });

  it("leaves out dinners built on bread, rice, pasta, or tortillas for low-carb diets", () => {
    const grainStyles = /tacos|rice|noodle|pasta|sandwich/;
    for (let seed = 1; seed <= 50; seed++) {
      const themes = pickDinnerThemes(7, ["keto"], seeded(seed));
      expect(themes.filter((theme) => grainStyles.test(theme.format))).toEqual([]);
    }
  });
});
