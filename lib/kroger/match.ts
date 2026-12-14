import "server-only";
import type { GroceryProductMatch, MatchedProduct } from "./grocery-match";
import { preferredProduct } from "./preferred";
import { searchProducts, type KrogerProduct } from "./products";

// One store product per grocery ingredient, for the user to approve before
// anything is added to the cart. No match means the ingredient needs attention
// and is left out of the cart.

export type { GroceryProductMatch, MatchedProduct };

const CONCURRENCY = 4;
const RESULTS_PER_INGREDIENT = 5;

/** Runs `task` for each name, a few at a time so a long list doesn't flood Kroger. */
async function eachName<T>(names: readonly string[], task: (name: string) => Promise<T>) {
  const results: T[] = new Array(names.length);
  let next = 0;
  async function worker() {
    while (next < names.length) {
      const index = next;
      next += 1;
      results[index] = await task(names[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, names.length) }, () => worker()));
  return results;
}

function toMatch(product: KrogerProduct): MatchedProduct {
  return {
    upc: product.upc,
    name: product.name,
    brand: product.brand,
    size: product.size,
    price: product.price,
    promoPrice: product.promoPrice,
  };
}

/**
 * Looks up each ingredient at `locationId`. A failed lookup leaves that
 * ingredient unmatched instead of failing the whole list.
 */
export async function matchGroceries(
  names: readonly string[],
  locationId: string,
): Promise<GroceryProductMatch[]> {
  return eachName(names, async (name) => {
    try {
      const products = await searchProducts(name, locationId, RESULTS_PER_INGREDIENT);
      const product = preferredProduct(products);
      return {
        name,
        product: product ? toMatch(product) : null,
        alternatives: products
          .filter((other) => other !== product)
          .sort((a, b) => Number(b.inStock) - Number(a.inStock))
          .map(toMatch),
      };
    } catch (error) {
      console.error(
        `matchGroceries failed for "${name}":`,
        error instanceof Error ? error.message : error,
      );
      return { name, product: null, alternatives: [] };
    }
  });
}

/**
 * Every product the same search offers for each ingredient, to check what the
 * user approved against. Throws if any lookup fails.
 */
export async function productChoices(names: readonly string[], locationId: string) {
  const choices = await eachName(names, async (name) => {
    const products = await searchProducts(name, locationId, RESULTS_PER_INGREDIENT);
    return [name, products] as const;
  });
  return new Map(choices);
}
