/**
 * Our pick for an ingredient and the rest, best first. `fit` is the model's
 * probability that each product (same order as `products`) is the best buy;
 * without it, Kroger's own order decides. Either way an in-stock product wins
 * over one that's out, and out-of-stock products go last.
 */
export function orderByFit<T extends { inStock: boolean }>(
  products: readonly T[],
  fit: readonly number[] | null,
) {
  const ordered = products
    .map((product, index) => ({ product, index, fit: fit?.[index] ?? 0 }))
    .sort(
      (a, b) =>
        Number(b.product.inStock) - Number(a.product.inStock) || b.fit - a.fit || a.index - b.index,
    )
    .map(({ product }) => product);
  return { product: ordered[0] ?? null, alternatives: ordered.slice(1) };
}
