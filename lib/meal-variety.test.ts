import { describe, expect, it } from "vitest";
import { pickDinnerThemes, type DinnerTheme } from "./meal-variety";

// A repeatable stand-in for Math.random.
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
const formats = (themes: DinnerTheme[]) => themes.flatMap((t) => ("format" in t ? [t.format] : []));

/** How many of the seeds' weeks include `cuisine`. */
const weeksWith = (
  cuisine: string,
  options: Omit<Parameters<typeof pickDinnerThemes>[1], "random">,
) =>
  SEEDS.filter((seed) =>
    pickDinnerThemes(5, { ...options, random: seeded(seed) }).some((t) => t.cuisine === cuisine),
  ).length;

describe("pickDinnerThemes", () => {
  it("gives a week a different cuisine and style of dish for every dinner", () => {
    for (const seed of SEEDS) {
      const themes = pickDinnerThemes(7, { dietaryRestrictions: [], random: seeded(seed) });
      expect(new Set(themes.map((theme) => theme.cuisine)).size).toBe(7);
      expect(new Set(formats(themes)).size).toBe(7);
    }
  });

  it("leaves out dinners built on bread, rice, pasta, or tortillas for low-carb diets", () => {
    const grainStyles = /tacos|rice|noodle|pasta|sandwich/;
    for (const seed of SEEDS) {
      const themes = pickDinnerThemes(7, { dietaryRestrictions: ["keto"], random: seeded(seed) });
      expect(formats(themes).filter((format) => grainStyles.test(format))).toEqual([]);
    }
  });

  it("brings up favorite cuisines more often and last week's less often", () => {
    const usual = weeksWith("Korean", { dietaryRestrictions: [] });
    expect(
      weeksWith("Korean", { dietaryRestrictions: [], favoriteCuisines: ["Korean"] }),
    ).toBeGreaterThan(usual * 1.5);
    expect(
      weeksWith("Korean", { dietaryRestrictions: [], recentCuisines: ["Korean"] }),
    ).toBeLessThan(usual * 0.6);
  });

  it("keeps less familiar cuisines rare for cautious eaters", () => {
    const usual = weeksWith("Moroccan", { dietaryRestrictions: [] });
    expect(
      weeksWith("Moroccan", { dietaryRestrictions: [], adventurousness: "classic" }),
    ).toBeLessThan(usual * 0.5);
  });

  it("brings back one loved dinner in a week of three or more, without doubling its cuisine", () => {
    const favorites = [{ title: "Beef bulgogi bowls", cuisine: "Korean" }];
    for (const seed of SEEDS.slice(0, 50)) {
      const themes = pickDinnerThemes(4, {
        dietaryRestrictions: [],
        favorites,
        random: seeded(seed),
      });
      expect(themes).toHaveLength(4);
      expect(themes.filter((theme) => "favorite" in theme)).toEqual([
        { favorite: "Beef bulgogi bowls", cuisine: "Korean" },
      ]);
      expect(themes.filter((theme) => theme.cuisine === "Korean")).toHaveLength(1);
    }
    // A swap or a short week stays new.
    expect(pickDinnerThemes(2, { dietaryRestrictions: [], favorites })).not.toContainEqual(
      expect.objectContaining({ favorite: expect.any(String) }),
    );
  });
});
