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

describe("planWeek with saved recipes", () => {
  const saved = (title: string, mainProtein: Protein, ...ingredients: string[]) => ({
    ...meal(title, ...ingredients),
    mainProtein,
    cuisine: "Mexican",
    recipeId: `id-${title}`,
  });

  it("plans new dinners around saved ones, which take the last sessions as they are", async () => {
    const generate = vi
      .fn<GenerateMeals>()
      .mockResolvedValueOnce([meal("Curry", "chickpeas"), meal("Risotto", "arborio rice")]);
    const tacos = saved("Chicken tacos", "chicken", "tortillas", "chicken thighs");
    const burritos = saved("Chicken burritos", "chicken", "tortillas");

    const result = await planWeek(
      { ...request, dinners: 4, nights: [2, 1, 1, 1], avoid: ["Soup"], saved: [tacos, burritos] },
      generate,
    );

    expect(titles(result)).toEqual(["Curry", "Risotto", "Chicken tacos", "Chicken burritos"]);
    expect(result.ok && result.meals.at(-1)).toMatchObject({ recipeId: "id-Chicken burritos" });
    expect(generate).toHaveBeenCalledOnce();
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({
        dinners: 2,
        nights: [2, 1],
        avoid: ["Soup", "Chicken tacos", "Chicken burritos"],
        recentCuisines: ["Mexican"],
        // Two saved chicken dinners use up chicken for the week.
        avoidProteins: ["chicken"],
        shopping: ["tortillas", "chicken thighs"],
        // The saved dinners eat into the pantry first.
        pantry: [
          { name: "tortillas", quantity: 6, unit: "each", expiresOn: "2026-11-20", state: "have" },
          { name: "coconut milk", quantity: 1, unit: "can", expiresOn: null, state: "have" },
        ],
      }),
    );
    // Loved dinners come back through the cookbook, so no theme brings one back.
    const [{ themes: asked }] = generate.mock.calls[0];
    expect(asked?.every((theme) => "format" in theme)).toBe(true);
  });

  it("counts saved dinners' proteins when checking new ones", async () => {
    const generate = vi
      .fn<GenerateMeals>()
      .mockResolvedValueOnce([withProtein("chicken", "Chicken curry"), meal("Risotto", "rice")])
      .mockResolvedValueOnce([withProtein("beef", "Beef chili")]);

    const result = await planWeek(
      {
        ...request,
        dinners: 4,
        saved: [saved("Tacos", "chicken"), saved("Fajitas", "chicken")],
      },
      generate,
    );

    expect(titles(result)).toEqual(["Risotto", "Beef chili", "Tacos", "Fajitas"]);
  });

  it("needs no new dinners when saved ones fill the week, and keeps them when new ones fail", async () => {
    const generate = vi.fn<GenerateMeals>().mockResolvedValue(null);
    const week = [saved("A", "beef"), saved("B", "pork"), saved("C", "fish")];

    expect(titles(await planWeek({ ...request, saved: week }, generate))).toEqual(["A", "B", "C"]);
    expect(generate).not.toHaveBeenCalled();

    expect(titles(await planWeek({ ...request, dinners: 4, saved: week }, generate))).toEqual([
      "A",
      "B",
      "C",
    ]);
    // One saved dinner isn't a week on its own.
    expect(await planWeek({ ...request, saved: week.slice(0, 1) }, generate)).toEqual({
      ok: false,
    });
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
