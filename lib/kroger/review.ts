import type { GroceryAmount } from "@/lib/groceries";
import { packagesNeeded } from "@/lib/shopping";
import type { GroceryProductMatch, MatchedProduct } from "./grocery-match";

// What the Kroger cart will hold for each grocery item while the user reviews
// it: our pick or theirs, how many packages, and what that costs. Pure, so the
// page and its summary agree. The server checks the products again on submit.

export type CartLine = {
  /** Our pick first, then the other products the search found. */
  options: MatchedProduct[];
  /** What the item will be bought as: the user's pick while it's still offered, else ours. */
  product: MatchedProduct | null;
  /** How many of `product` cover what's needed. Zero when nothing matched. */
  packages: number;
  /** Price of one package, the sale price when there is one. */
  unitPrice: number | null;
  /** Price of all the packages, in dollars. */
  total: number | null;
  /** Going to the cart: matched and not left out. */
  inCart: boolean;
};

const cents = (dollars: number) => Math.round(dollars * 100) / 100;

/** The product price the cart pays: the sale price when there is one. */
export const priceOf = (product: MatchedProduct) => product.promoPrice ?? product.price;

/** The cart line for one grocery item. `pick` is a UPC the user chose; `skipped` leaves it out. */
export function cartLine(
  needed: readonly GroceryAmount[],
  match: GroceryProductMatch | undefined,
  pick: string | undefined,
  skipped: boolean,
): CartLine {
  const options = match?.product ? [match.product, ...match.alternatives] : [];
  const product = options.find((option) => option.upc === pick) ?? options[0] ?? null;
  if (!product) {
    return { options, product, packages: 0, unitPrice: null, total: null, inCart: false };
  }
  const packages = packagesNeeded(needed, product.size);
  const unitPrice = priceOf(product);
  return {
    options,
    product,
    packages,
    unitPrice,
    total: unitPrice == null ? null : cents(unitPrice * packages),
    inCart: !skipped,
  };
}

/** What the cart adds up to. Products without a listed price aren't in `total`. */
export function cartTotals(lines: readonly CartLine[]) {
  const inCart = lines.filter((line) => line.inCart);
  return {
    count: inCart.length,
    total: cents(inCart.reduce((sum, line) => sum + (line.total ?? 0), 0)),
    unpriced: inCart.filter((line) => line.total == null).length,
    unmatched: lines.filter((line) => !line.product).length,
  };
}
