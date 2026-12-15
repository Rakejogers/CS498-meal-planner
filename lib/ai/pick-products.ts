import "server-only";
import { experimental_decide, type Experimental_DecisionStatePart } from "ai";
import { formatGroceryAmount, type GroceryAmount } from "@/lib/groceries";
import type { KrogerProduct } from "@/lib/kroger/products";
import { packagesNeeded } from "@/lib/shopping";

// Ranks the products a store search found for one ingredient by how well each
// fits what the recipes need, through Jev on the Vercel AI Gateway. Jev is a
// decision model: it answers one Choice question with a probability for every
// product in about a quarter second. lib/kroger/preferred.ts turns that into
// an order, and Kroger's own order stands in whenever this returns null.

/** Pinned: the unversioned "jev" alias doesn't take images. */
const MODEL = "typesafe-ai/jev-1.14.0";

/**
 * Below this, the text alone didn't settle it (say, fresh herbs vs. a paste
 * with a similar name), so Jev looks at the product photos too. Photos add
 * about half a second, so only the unclear ingredients get them.
 */
const SURE = 0.6;

// Past these the list shows Kroger's order instead of waiting.
const TEXT_TIMEOUT_MS = 2500;
const PHOTO_TIMEOUT_MS = 4000;

/** What one grocery item needs, for the model to judge products against. */
export type ProductNeed = {
  name: string;
  /** What's left to buy. Empty when unknown. */
  needed: readonly GroceryAmount[];
  /** The dinners it's for. */
  dishes: readonly string[];
};

const INSTRUCTIONS = `A home cook is buying groceries for this week's dinners. Which store product is the best buy for the ingredient?
First, it must be the ingredient the recipes mean, in the same form: fresh vs. dried, ground, or paste; raw vs. cooked; plain vs. flavored or seasoned; the same cut. Every word of the ingredient counts: heavy cream is heavy cream, not light whipping cream; plain yogurt isn't Greek yogurt unless it says so. A substitute only wins when nothing else is the real thing.
Then prefer the package that covers the amount needed with the least left over, at a fair total price, and in stock.`;

const money = (dollars: number) => `$${dollars.toFixed(2)}`;
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

function describe(product: KrogerProduct, need: ProductNeed) {
  const price = product.promoPrice ?? product.price;
  const packages = packagesNeeded(need.needed, product.size);
  return [
    product.brand && !plain(product.name).startsWith(plain(product.brand))
      ? `${product.brand} ${product.name}`
      : product.name,
    product.size && `size ${product.size}`,
    price != null &&
      (packages > 1
        ? `${packages} packages for ${money(price * packages)}`
        : `${money(price)} for one`),
    product.promoPrice != null && "on sale",
    !product.inStock && "out of stock",
  ]
    .filter(Boolean)
    .join(", ");
}

async function decide(need: ProductNeed, products: readonly KrogerProduct[], photos: boolean) {
  const criteria = Object.fromEntries(
    products.map((product, index) => [`p${index}`, describe(product, need)]),
  );
  const state: Experimental_DecisionStatePart[] = [
    {
      type: "json",
      value: {
        ingredient: need.name,
        needed: need.needed.length ? need.needed.map(formatGroceryAmount).join(" + ") : "unknown",
        recipes: [...need.dishes],
      },
    },
  ];
  if (photos) {
    products.forEach((product, index) => {
      if (!product.largeImageUrl) return;
      state.push(
        { type: "text", text: `Photo of p${index}:` },
        { type: "file", mediaType: "image/jpeg", data: new URL(product.largeImageUrl) },
      );
    });
  }

  const { answers } = await experimental_decide({
    model: MODEL,
    state,
    questions: { best: { type: "choice", instructions: INSTRUCTIONS, criteria } },
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(photos ? PHOTO_TIMEOUT_MS : TEXT_TIMEOUT_MS),
  });
  const { choice, probabilities } = answers.best;
  return products.map((_, index) =>
    probabilities ? (probabilities[`p${index}`] ?? 0) : choice === `p${index}` ? 1 : 0,
  );
}

// The same search for the same need gets the same answer, so a reload of the
// grocery list doesn't ask again. Per server instance; prices and stock are
// part of the key, so a change at the store asks afresh.
const CACHE_LIMIT = 1000;
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; fit: number[] }>();

function cacheKey(need: ProductNeed, products: readonly KrogerProduct[]) {
  return JSON.stringify([
    need.name,
    need.needed,
    need.dishes,
    products.map((product) => [product.upc, product.price, product.promoPrice, product.inStock]),
  ]);
}

/**
 * The probability that each of `products` is the best buy for `need`, in the
 * same order. Null when there's nothing to choose between, in tests, or when
 * the model fails or is slow; then Kroger's order stands.
 */
export async function rankProducts(
  need: ProductNeed,
  products: readonly KrogerProduct[],
): Promise<number[] | null> {
  if (products.length < 2 || process.env.PLAN_GENERATOR === "fake") return null;

  const key = cacheKey(need, products);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.fit;

  let fit: number[];
  try {
    fit = await decide(need, products, false);
  } catch (error) {
    console.error(
      `rankProducts failed for "${need.name}":`,
      error instanceof Error ? error.message : error,
    );
    return null;
  }
  if (Math.max(...fit) < SURE && products.some((product) => product.largeImageUrl)) {
    // The text answer still counts if the photos can't be read in time.
    fit = await decide(need, products, true).catch(() => fit);
  }

  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), fit });
  return fit;
}
