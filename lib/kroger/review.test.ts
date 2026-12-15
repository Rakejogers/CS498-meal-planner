import { describe, expect, it } from "vitest";
import type { MatchedProduct } from "./grocery-match";
import { cartLine, cartTotals } from "./review";

const product = (upc: string, extra: Partial<MatchedProduct> = {}): MatchedProduct => ({
  upc,
  name: `Product ${upc}`,
  brand: null,
  size: null,
  price: 2,
  promoPrice: null,
  imageUrl: null,
  inStock: true,
  ...extra,
});

const match = {
  name: "black beans",
  product: product("ours", { size: "15 oz", price: 1.29 }),
  alternatives: [product("theirs", { size: "15 oz", price: 1.49, promoPrice: 0.99 })],
};
const threeCans = [{ quantity: 3, unit: "can" as const }];

describe("cartLine", () => {
  it("prices the user's pick at its sale price, per package", () => {
    const line = cartLine(threeCans, match, "theirs", false);
    expect(line.product?.upc).toBe("theirs");
    expect(line.packages).toBe(3);
    expect(line.total).toBe(2.97);
  });

  it("falls back to our pick when the user's is no longer offered", () => {
    expect(cartLine(threeCans, match, "gone", false).product?.upc).toBe("ours");
  });
});

describe("cartTotals", () => {
  it("adds up only what's going to the cart and counts what isn't priced or matched", () => {
    const totals = cartTotals([
      cartLine(threeCans, match, undefined, false),
      cartLine(threeCans, match, "theirs", true),
      cartLine(
        threeCans,
        { ...match, product: product("free", { price: null }) },
        undefined,
        false,
      ),
      cartLine(threeCans, { name: "saffron", product: null, alternatives: [] }, undefined, false),
    ]);
    expect(totals).toEqual({ count: 2, total: 3.87, unpriced: 1, unmatched: 1 });
  });
});
