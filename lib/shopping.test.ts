import { describe, expect, it } from "vitest";
import type { Ingredient } from "./meal-plan";
import type { PantryItem } from "./pantry";
import { packagesNeeded, weekShopping } from "./shopping";

const meal = (...ingredients: Omit<Ingredient, "aisle">[]) => ({
  ingredients: ingredients.map((ingredient) => ({ ...ingredient, aisle: "pantry" as const })),
});

const stock = (overrides: Partial<PantryItem>): PantryItem => ({
  id: "00000000-0000-0000-0000-000000000000",
  name: "rice",
  state: "have",
  quantity: 1,
  unit: "cup",
  aisle: "pantry",
  boughtOn: null,
  openedOn: null,
  expiresOn: null,
  ...overrides,
});

const statusOf = (items: ReturnType<typeof weekShopping>) =>
  Object.fromEntries(items.map((item) => [item.name, [item.status, item.toBuy]]));

describe("weekShopping", () => {
  it("leaves off what the pantry covers and buys only what it's short", () => {
    const items = weekShopping(
      [
        meal(
          { name: "rice", quantity: 1, unit: "cup" },
          { name: "eggs", quantity: 4, unit: "each" },
        ),
        meal(
          { name: "rice", quantity: 2, unit: "cup" },
          { name: "cilantro", quantity: 1, unit: "bunch" },
        ),
      ],
      [
        // Plurals and units fold together: 500 ml of rice is about 2.1 cups.
        stock({ name: "Rice", quantity: 500, unit: "ml" }),
        stock({ name: "egg", quantity: 12, unit: "each" }),
      ],
    );
    expect(statusOf(items)).toEqual({
      cilantro: ["buy", [{ quantity: 1, unit: "bunch" }]],
      eggs: ["have", []],
      rice: ["partial", [{ quantity: 0.89, unit: "cup" }]],
    });
  });

  it("rounds a shortfall of counted things up to whole ones", () => {
    const [onions] = weekShopping(
      [meal({ name: "yellow onion", quantity: 2.5, unit: "each" })],
      [stock({ name: "yellow onions", quantity: 1, unit: "each" })],
    );
    expect(onions).toMatchObject({ status: "partial", toBuy: [{ quantity: 2, unit: "each" }] });
  });

  it("asks the user to check what it can't compare or isn't sure of", () => {
    const items = weekShopping(
      [
        meal(
          { name: "chicken thighs", quantity: 1.5, unit: "lb" },
          { name: "milk", quantity: 1, unit: "cup" },
        ),
      ],
      [
        stock({ name: "chicken thighs", quantity: 2, unit: "each" }),
        stock({ name: "milk", quantity: 4, unit: "cup", state: "unsure" }),
      ],
    );
    expect(items.map((item) => item.status)).toEqual(["check", "check"]);
    expect(items[0].toBuy).toEqual([{ quantity: 1.5, unit: "lb" }]);
  });

  it("buys everything when the pantry item is out", () => {
    const [rice] = weekShopping(
      [meal({ name: "rice", quantity: 1, unit: "cup" })],
      [stock({ state: "out", quantity: 3 })],
    );
    expect(rice.status).toBe("buy");
  });

  it("skips dinners already made but keeps the others' numbers", () => {
    const items = weekShopping(
      [
        {
          ...meal({ name: "tortillas", quantity: 8, unit: "each" }),
          cookedAt: "2026-12-01T00:00:00Z",
        },
        meal({ name: "rice", quantity: 1, unit: "cup" }),
      ],
      [],
    );
    expect(items).toMatchObject([{ name: "rice", meals: [1] }]);
  });

  it("treats a pantry amount within a hair of the recipe as enough", () => {
    const [rice] = weekShopping(
      [meal({ name: "rice", quantity: 1, unit: "cup" })],
      [stock({ quantity: 0.99 })],
    );
    expect(rice.status).toBe("have");
  });
});

describe("packagesNeeded", () => {
  it("buys enough packages to cover the amount", () => {
    expect(packagesNeeded([{ quantity: 3, unit: "can" }], "15 oz")).toBe(3);
    expect(packagesNeeded([{ quantity: 6, unit: "can" }], "4 ct")).toBe(2);
    expect(packagesNeeded([{ quantity: 2, unit: "bunch" }], null)).toBe(2);
    expect(packagesNeeded([{ quantity: 20, unit: "oz" }], "16 oz")).toBe(2);
    expect(packagesNeeded([{ quantity: 18, unit: "each" }], "12 ct")).toBe(2);
    expect(packagesNeeded([{ quantity: 2, unit: "lb" }], "1 lb")).toBe(2);
  });

  it("buys one when the size can't be read or the amount is tiny", () => {
    expect(packagesNeeded([{ quantity: 4, unit: "cup" }], "family size")).toBe(1);
    expect(packagesNeeded([{ quantity: 1, unit: "tsp" }], "2 oz")).toBe(1);
  });

  it("caps a cart line so a bad size read can't fill the cart", () => {
    expect(packagesNeeded([{ quantity: 50, unit: "lb" }], "1 oz")).toBe(6);
  });
});
