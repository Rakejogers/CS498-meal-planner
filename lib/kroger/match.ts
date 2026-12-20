import "server-only";
import { rankProducts, type ProductNeed } from "@/lib/ai/pick-products";
import type { GroceryProductMatch, MatchedProduct } from "./grocery-match";
import { orderByFit } from "./preferred";
import { searchProducts, type KrogerProduct } from "./products";

// One store product per grocery ingredient, for the user to approve before
// anything is added to the cart, with the other products the search found as
// replacements. A decision model ranks them against what the recipes need
// (lib/ai/pick-products.ts). No match means the ingredient needs attention and
// is left out of the cart.

export type { GroceryProductMatch, MatchedProduct, ProductNeed };

const CONCURRENCY = 4;
/** Enough choices that a smaller or plainer package is usually among them. */
const RESULTS_PER_INGREDIENT = 8;

/** Runs `task` for each item, a few at a time so a long list doesn't flood Kroger. */
async function eachItem<I, T>(items: readonly I[], task: (item: I) => Promise<T>) {
  const results: T[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, () => worker()));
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
    imageUrl: product.imageUrl,
    inStock: product.inStock,
  };
}

/**
 * Looks up each ingredient at `locationId` and ranks what comes back. A plain
 * name works too, judged without amounts or dinners. A failed lookup leaves
 * that ingredient unmatched instead of failing the whole list; a failed
 * ranking keeps Kroger's order.
 */
export async function matchGroceries(
  needs: readonly (string | ProductNeed)[],
  locationId: string,
): Promise<GroceryProductMatch[]> {
  // Ranking starts as each search comes back rather than holding up the next
  // search, so the whole list costs about one ranking more than the searches.
  const searched = await eachItem(needs, async (entry) => {
    const need = typeof entry === "string" ? { name: entry, needed: [], dishes: [] } : entry;
    try {
      const products = await searchProducts(need.name, locationId, RESULTS_PER_INGREDIENT);
      return { name: need.name, products, fit: rankProducts(need, products) };
    } catch (error) {
      console.error(
        `matchGroceries failed for "${need.name}":`,
        error instanceof Error ? error.message : error,
      );
      return { name: need.name, products: [], fit: Promise.resolve(null) };
    }
  });

  return Promise.all(
    searched.map(async ({ name, products, fit }) => {
      const { product, alternatives } = orderByFit(products, await fit);
      return {
        name,
        product: product ? toMatch(product) : null,
        alternatives: alternatives.map(toMatch),
      };
    }),
  );
}

/**
 * Every product the same search offers for each ingredient, to check what the
 * user approved against. Throws if any lookup fails.
 */
export async function productChoices(names: readonly string[], locationId: string) {
  const choices = await eachItem(names, async (name) => {
    const products = await searchProducts(name, locationId, RESULTS_PER_INGREDIENT);
    return [name, products] as const;
  });
  return new Map(choices);
}
