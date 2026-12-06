import { describe, expect, it } from "vitest";
import type { PantryItem } from "./pantry";
import { mergeIntoPantry, parsePackageSize, purchasedAmount } from "./restock";

describe("parsePackageSize", () => {
  it.each([
    ["16 oz", { quantity: 16, unit: "oz" }],
    ["1/2 gal", { quantity: 1.89, unit: "l" }],
    ["64 fl oz", { quantity: 1892.71, unit: "ml" }],
    ["12 ct", { quantity: 12, unit: "each" }],
    ["3 LB", { quantity: 3, unit: "lb" }],
    ["1.5 lbs", { quantity: 1.5, unit: "lb" }],
  ])("reads %s", (size, amount) => {
    expect(parsePackageSize(size)).toEqual(amount);
  });

  it.each([null, "", "family size", "each pack"])("gives up on %s", (size) => {
    expect(parsePackageSize(size)).toBeNull();
  });
});

describe("purchasedAmount", () => {
  it("brings home the whole package when it's more than the recipes use", () => {
    expect(purchasedAmount([{ quantity: 1, unit: "cup" }], "16 fl oz")).toEqual({
      quantity: 2.0,
      unit: "cup",
    });
  });

  it("keeps the recipe amount when it's more than one package", () => {
    expect(purchasedAmount([{ quantity: 3, unit: "lb" }], "16 oz")).toEqual({
      quantity: 3,
      unit: "lb",
    });
  });

  it("uses the amount in the package's kind of measure when the list has several", () => {
    expect(
      purchasedAmount(
        [
          { quantity: 2, unit: "each" },
          { quantity: 8, unit: "oz" },
        ],
        "1 lb",
      ),
    ).toEqual({ quantity: 16, unit: "oz" });
  });

  it("falls back to the recipe amount, rounding counted things up to whole ones", () => {
    expect(purchasedAmount([{ quantity: 1.5, unit: "each" }], "1 bag")).toEqual({
      quantity: 2,
      unit: "each",
    });
    expect(purchasedAmount([{ quantity: 2, unit: "each" }], "1.25 lb")).toEqual({
      quantity: 2,
      unit: "each",
    });
  });
});

const pantryItem = (overrides: Partial<PantryItem>): PantryItem => ({
  id: "00000000-0000-0000-0000-000000000000",
  name: "milk",
  state: "have",
  quantity: 1,
  unit: "cup",
  aisle: "dairy-eggs",
  boughtOn: "2026-11-01",
  openedOn: "2026-11-02",
  expiresOn: "2026-11-09",
  ...overrides,
});

describe("mergeIntoPantry", () => {
  const today = "2026-12-05";

  it("adds groceries to what's left, converting into the pantry's unit", () => {
    const [milk] = mergeIntoPantry(
      [pantryItem({ quantity: 1, unit: "cup" })],
      [{ name: "Milk", quantity: 1, unit: "l", aisle: "dairy-eggs" }],
      { mode: "add", today },
    );
    expect(milk).toMatchObject({ name: "milk", quantity: 5.23, unit: "cup", state: "have" });
    // A new carton: bought today, and the old carton's dates are gone.
    expect(milk).toMatchObject({ boughtOn: today, openedOn: null, expiresOn: null });
  });

  it("starts over when the item was out or its unit can't convert", () => {
    const writes = mergeIntoPantry(
      [
        pantryItem({ name: "milk", state: "out", quantity: 0 }),
        pantryItem({ name: "chicken thighs", unit: "each", quantity: 2, aisle: "meat-seafood" }),
      ],
      [
        { name: "milk", quantity: 1, unit: "l", aisle: "dairy-eggs" },
        { name: "chicken thighs", quantity: 2, unit: "lb", aisle: "other" },
      ],
      { mode: "add", today },
    );
    expect(writes).toMatchObject([
      { name: "milk", quantity: 1, unit: "l", state: "have" },
      // An unknown aisle keeps the one the pantry already had.
      { name: "chicken thighs", quantity: 2, unit: "lb", aisle: "meat-seafood" },
    ]);
  });

  it("adds up a food listed twice in one trip", () => {
    const writes = mergeIntoPantry(
      [],
      [
        { name: "rice", quantity: 1, unit: "lb", aisle: "pantry" },
        { name: "Rice ", quantity: 16, unit: "oz", aisle: "pantry" },
      ],
      { mode: "add", today },
    );
    expect(writes).toMatchObject([{ name: "rice", quantity: 2, unit: "lb" }]);
  });

  it("replaces the amount with what a photo or description shows, keeping the dates", () => {
    const [milk] = mergeIntoPantry(
      [pantryItem({ quantity: 4, unit: "cup" })],
      [{ name: "milk", quantity: 0.5, unit: "l", aisle: "dairy-eggs", state: "low" }],
      { mode: "set" },
    );
    expect(milk).toMatchObject({
      quantity: 0.5,
      unit: "l",
      state: "low",
      boughtOn: "2026-11-01",
      openedOn: "2026-11-02",
    });
  });

  it("caps an amount at what the pantry can hold", () => {
    const [rice] = mergeIntoPantry(
      [pantryItem({ name: "rice", quantity: 9000, unit: "g" })],
      [{ name: "rice", quantity: 5, unit: "kg", aisle: "pantry" }],
      { mode: "add", today },
    );
    expect(rice.quantity).toBe(9999);
  });
});
