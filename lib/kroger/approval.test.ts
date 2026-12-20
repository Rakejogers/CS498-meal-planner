import { describe, expect, it } from "vitest";
import { approvedCartItems } from "./approval";
import { orderByFit } from "./preferred";

const onList = new Set(["yellow onion", "chicken thighs"]);
const matches = new Map([
  ["yellow onion", ["111"]],
  ["chicken thighs", ["222", "333"]],
]);

describe("approvedCartItems", () => {
  it("sends only the products the user left approved", () => {
    expect(approvedCartItems([{ name: "yellow onion", upc: "111" }], onList, matches)).toEqual([
      { upc: "111", quantity: 1 },
    ]);
  });

  it("combines one product that covers two ingredients", () => {
    const shared = new Map([
      ["yellow onion", ["111"]],
      ["onion", ["111"]],
    ]);
    expect(
      approvedCartItems(
        [
          { name: "yellow onion", upc: "111" },
          { name: "onion", upc: "111" },
        ],
        new Set(["yellow onion", "onion"]),
        shared,
      ),
    ).toEqual([{ upc: "111", quantity: 2 }]);
  });

  it("buys as many packages as each ingredient needs", () => {
    expect(
      approvedCartItems(
        [
          { name: "yellow onion", upc: "111" },
          { name: "chicken thighs", upc: "222" },
        ],
        onList,
        matches,
        new Map([["chicken thighs", 3]]),
      ),
    ).toEqual([
      { upc: "111", quantity: 1 },
      { upc: "222", quantity: 3 },
    ]);
  });

  it("refuses a product that wasn't a match for that ingredient", () => {
    expect(approvedCartItems([{ name: "yellow onion", upc: "999" }], onList, matches)).toBeNull();
  });

  it("refuses an ingredient that isn't on the grocery list", () => {
    expect(approvedCartItems([{ name: "saffron", upc: "111" }], onList, matches)).toBeNull();
  });
});

describe("orderByFit", () => {
  const products = [
    { upc: "first", inStock: true },
    { upc: "out", inStock: false },
    { upc: "smaller", inStock: true },
  ];
  const upcs = (order: ReturnType<typeof orderByFit<(typeof products)[number]>>) =>
    [order.product, ...order.alternatives].map((product) => product?.upc);

  it("keeps Kroger's order without the model, with out-of-stock results last", () => {
    expect(upcs(orderByFit(products, null))).toEqual(["first", "smaller", "out"]);
  });

  it("puts the model's best fit first, but never an out-of-stock one over one in stock", () => {
    expect(upcs(orderByFit(products, [0.2, 0.7, 0.1]))).toEqual(["first", "smaller", "out"]);
    expect(upcs(orderByFit(products, [0.2, 0.1, 0.7]))).toEqual(["smaller", "first", "out"]);
  });

  it("keeps the first result when nothing is in stock", () => {
    expect(orderByFit([{ upc: "only", inStock: false }], null).product?.upc).toBe("only");
  });
});
