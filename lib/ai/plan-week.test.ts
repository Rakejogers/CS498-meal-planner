import { describe, expect, it, vi } from "vitest";
import type { GeneratedMeal } from "@/lib/meal-plan";
import type { Protein } from "@/lib/meal-variety";
import { DEFAULT_TASTE } from "@/lib/preferences";
import { dinnerTimeLimit, planWeek, type GenerateMeals, type PlanRequest } from "./plan-week";

vi.mock("server-only", () => ({}));

const meal = (title: string, ...ingredients: string[]): GeneratedMeal => ({
  title,
  summary: "",
  totalMinutes: 30,
  servings: 2,
  ingredients: ingredients.map((name) => ({ name, quantity: 1, unit: "each", aisle: "other" })),
  steps: ["Cook it."],
  mainProtein: "other",
});

const withProtein = (mainProtein: Protein, title: string): GeneratedMeal => ({
  ...meal(title, "salt"),
  mainProtein,
});

const themes = (...cuisines: string[]) =>
  cuisines.map((cuisine) => ({ cuisine, format: "a skillet dinner" }));

const request: PlanRequest = {
  dinners: 3,
  householdSize: 2,
  preferences: {
    dietaryRestrictions: [],
    cannotEat: ["shellfish"],
    dislikes: [],
    likes: [],
    ...DEFAULT_TASTE,
  },
  pantry: [
    { name: "tortillas", quantity: 8, unit: "each", expiresOn: "2026-11-20", state: "have" },
    { name: "coconut milk", quantity: 1, unit: "can", expiresOn: null, state: "have" },
  ],
};

const titles = (result: Awaited<ReturnType<typeof planWeek>>) =>
  result.ok ? result.meals.map((m) => m.title) : null;

describe("planWeek", () => {
  it("replaces a meal that uses a can't-eat food, telling the model to avoid it and reuse the week's ingredients", async () => {
    const generate = vi
      .fn<GenerateMeals>()
      .mockResolvedValueOnce([
        meal("Tacos", "tortillas"),
        meal("Shrimp scampi", "shrimp"),
        meal("Curry", "chickpeas"),
      ])
      .mockResolvedValueOnce([meal("Risotto", "arborio rice")]);

    const result = await planWeek(request, generate);

    expect(titles(result)).toEqual(["Tacos", "Curry", "Risotto"]);
    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dinners: 1,
        avoid: ["Tacos", "Curry", "Shrimp scampi"],
        pantry: [
          { name: "tortillas", quantity: 7, unit: "each", expiresOn: "2026-11-20", state: "have" },
          { name: "coconut milk", quantity: 1, unit: "can", expiresOn: null, state: "have" },
        ],
        // The fill-in shares the week's shopping with the dinners kept.
        shopping: ["tortillas", "chickpeas"],
      }),
    );
  });

  it("holds back a cooking session's leftovers before planning the next one", async () => {
    const generate = vi
      .fn<GenerateMeals>()
      .mockResolvedValueOnce([meal("Tacos", "tortillas")])
      .mockResolvedValueOnce([meal("Soup", "broth")]);

    const result = await planWeek({ ...request, dinners: 2, nights: [3, 2] }, generate);

    expect(titles(result)).toEqual(["Tacos", "Soup"]);
    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dinners: 1,
        nights: [2],
        pantry: [
          { name: "tortillas", quantity: 5, unit: "each", expiresOn: "2026-11-20", state: "have" },
          { name: "coconut milk", quantity: 1, unit: "can", expiresOn: null, state: "have" },
        ],
      }),
    );
  });

  it("asks again for a dinner whose protein is used up, keeping its theme, and keeps it when the retry fails", async () => {
    const generate = vi
      .fn<GenerateMeals>()
      .mockResolvedValueOnce([
        withProtein("chicken", "Chicken tacos"),
        withProtein("chicken", "Chicken curry"),
        withProtein("chicken", "Chicken soup"),
        withProtein("beef", "Beef chili"),
      ])
      .mockResolvedValueOnce(null);

    const result = await planWeek(
      { ...request, dinners: 4, themes: themes("Mexican", "Indian", "Greek", "Tex-Mex") },
      generate,
    );

    expect(generate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dinners: 1,
        themes: themes("Greek"),
        avoidProteins: ["chicken"],
      }),
    );
    // A repeated protein beats a missing dinner.
    expect(titles(result)).toEqual([
      "Chicken tacos",
      "Chicken curry",
      "Beef chili",
      "Chicken soup",
    ]);
  });

  it("fails instead of returning a short week when the retry doesn't help", async () => {
    const generate = vi
      .fn<GenerateMeals>()
      .mockResolvedValueOnce([meal("Tacos", "tortillas"), meal("Crab cakes", "crab")])
      .mockResolvedValueOnce(null);

    expect(await planWeek(request, generate)).toEqual({ ok: false });
  });
});

describe("dinnerTimeLimit", () => {
  const swap = (totalMinutes: number) => ({
    title: "Lasagna",
    reason: "too-long" as const,
    totalMinutes,
    ingredients: [],
  });

  it("asks a swap for taking too long to come in quicker than the dinner it replaces", () => {
    expect(dinnerTimeLimit({ preferences: request.preferences, swap: swap(40) })).toBe(30);
    // Never above their weeknight time, and never below what a dinner can take.
    expect(dinnerTimeLimit({ preferences: request.preferences, swap: swap(75) })).toBe(45);
    expect(dinnerTimeLimit({ preferences: request.preferences, swap: swap(25) })).toBe(20);
  });
});
