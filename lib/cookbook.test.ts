import { describe, expect, it } from "vitest";
import {
  perDinner,
  pickSavedRecipes,
  recipeDraftSchema,
  scaleRecipe,
  swapSuggestions,
  type PickOptions,
  type Recipe,
} from "./cookbook";
import type { Protein } from "./meal-variety";

const recipe = (title: string, extra: Partial<Recipe> = {}): Recipe => ({
  id: title,
  title,
  summary: "",
  totalMinutes: 30,
  servings: 2,
  ingredients: [{ name: "rice", quantity: 1, unit: "cup", aisle: "pantry" }],
  steps: ["Cook it."],
  cuisine: null,
  mainProtein: "other",
  source: "plan",
  sourceUrl: null,
  queuedFor: null,
  rotate: true,
  createdAt: "2026-11-01T00:00:00Z",
  lastPlanned: "2026-10-05",
  timesCooked: 1,
  ...extra,
});

const options: PickOptions = {
  weekStart: "2026-12-21",
  thisWeek: "2026-12-14",
  slots: 4,
  mix: "favorites",
  recentTitles: [],
  disliked: [],
  preferences: { cannotEat: [], dietaryRestrictions: [], weeknightMinutes: 45 },
  random: () => 0.5,
};

const titles = (recipes: Recipe[]) => recipes.map((r) => r.title);

describe("scaleRecipe", () => {
  it("scales amounts to the household and rounds them to what a cook would measure", () => {
    const scaled = scaleRecipe(
      {
        ...recipe("Chili"),
        servings: 4,
        ingredients: [
          { name: "eggs", quantity: 3, unit: "each", aisle: "dairy-eggs" },
          { name: "garlic", quantity: 3, unit: "clove", aisle: "produce" },
          { name: "black beans", quantity: 1, unit: "can", aisle: "pantry" },
          { name: "cumin", quantity: 1, unit: "tsp", aisle: "spices" },
          { name: "chili powder", quantity: 0.25, unit: "tsp", aisle: "spices" },
          { name: "beef", quantity: 450, unit: "g", aisle: "meat-seafood" },
          { name: "salt", quantity: 1, unit: "pinch", aisle: "spices" },
        ],
      },
      2,
    );

    expect(scaled.servings).toBe(2);
    expect(scaled.ingredients.map((i) => i.quantity)).toEqual([1.5, 2, 0.5, 0.5, 0.125, 225, 1]);
  });

  it("keeps the household within the range a plan allows", () => {
    expect(scaleRecipe({ ...recipe("Chili"), servings: 6 }, 20).servings).toBe(12);
  });
});

describe("perDinner", () => {
  it("splits a batch cook's amounts back to one night, never down to nothing", () => {
    const meal = {
      ...recipe("Stew"),
      ingredients: [
        { name: "beef", quantity: 3, unit: "lb", aisle: "meat-seafood" },
        { name: "salt", quantity: 0.01, unit: "pinch", aisle: "spices" },
      ],
    } satisfies Recipe;

    expect(perDinner(meal, 3).ingredients.map((i) => i.quantity)).toEqual([1, 0.01]);
  });
});

describe("pickSavedRecipes", () => {
  it("always includes recipes asked for in the week, even ones planned recently, before any others", () => {
    const picked = pickSavedRecipes(
      [
        recipe("Rotating", { createdAt: "2026-10-01T00:00:00Z" }),
        recipe("Asked later", { queuedFor: "2026-12-21", createdAt: "2026-12-02T00:00:00Z" }),
        recipe("Asked first", {
          queuedFor: "2026-12-21",
          createdAt: "2026-12-01T00:00:00Z",
          lastPlanned: "2026-12-14",
        }),
      ],
      { ...options, recentTitles: ["Asked first"], mix: "new" },
    );

    // "Mostly new" fills one dinner, and the two asked for already cover it.
    expect(titles(picked)).toEqual(["Asked first", "Asked later"]);
  });

  it("never brings back a recipe they can't eat, disliked, turned off, planned recently, or asked for in another week", () => {
    const picked = pickSavedRecipes(
      [
        recipe("Shrimp tacos", {
          ingredients: [{ name: "shrimp", quantity: 1, unit: "lb", aisle: "meat-seafood" }],
          queuedFor: "2026-12-21",
        }),
        recipe("Meh pasta"),
        recipe("Only on request", { rotate: false }),
        recipe("Last week's curry"),
        recipe("This week's soup", { queuedFor: "2026-12-14" }),
        recipe("Old favorite"),
      ],
      {
        ...options,
        preferences: { ...options.preferences, cannotEat: ["shellfish"] },
        disliked: ["meh pasta"],
        recentTitles: ["Last Week's Curry"],
      },
    );

    expect(titles(picked)).toEqual(["Old favorite"]);
  });

  it("fills only as much of the week as the mix allows", () => {
    const many = ["A", "B", "C", "D", "E"].map((title) => recipe(title));

    expect(pickSavedRecipes(many, { ...options, mix: "new" })).toHaveLength(1);
    expect(pickSavedRecipes(many, { ...options, mix: "new", slots: 2 })).toHaveLength(0);
    expect(pickSavedRecipes(many, { ...options, mix: "mix", slots: 5 })).toHaveLength(2);
    expect(pickSavedRecipes(many, { ...options, mix: "favorites" })).toHaveLength(3);
  });

  it("keeps a protein to two dinners, counting the recipes asked for", () => {
    const chicken = (title: string, extra: Partial<Recipe> = {}) =>
      recipe(title, { mainProtein: "chicken" as Protein, ...extra });
    const picked = pickSavedRecipes(
      [
        chicken("Asked chicken", { queuedFor: "2026-12-21" }),
        chicken("Chicken tacos"),
        chicken("Chicken soup"),
        recipe("Bean chili", { mainProtein: "beans or lentils" }),
      ],
      options,
    );

    expect(picked.filter((r) => r.mainProtein === "chicken")).toHaveLength(2);
    expect(titles(picked)).toContain("Bean chili");
  });
});

describe("swapSuggestions", () => {
  it("offers recipes not yet in the week, untried ones first, then the longest since planned", () => {
    const suggestions = swapSuggestions(
      [
        recipe("In the week"),
        recipe("Planned in October", { lastPlanned: "2026-10-05" }),
        recipe("Planned in November", { lastPlanned: "2026-11-02" }),
        recipe("New import", { lastPlanned: null, source: "link" }),
      ],
      {
        weekTitles: ["in the week"],
        disliked: [],
        preferences: { cannotEat: [], dietaryRestrictions: [] },
      },
    );

    expect(titles(suggestions)).toEqual([
      "New import",
      "Planned in October",
      "Planned in November",
    ]);
  });
});

describe("recipeDraftSchema", () => {
  it("only accepts web links as a recipe's source, since its page links there", () => {
    const draft = {
      ...recipe("Chili"),
      source: "link",
      sourceUrl: "https://example.com/chili",
    };

    expect(recipeDraftSchema.safeParse(draft).success).toBe(true);
    expect(
      recipeDraftSchema.safeParse({ ...draft, sourceUrl: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(recipeDraftSchema.safeParse({ ...draft, source: "plan" }).success).toBe(false);
  });
});
