"use client";

import { ExternalLink, Loader2, ShoppingCart } from "lucide-react";
import { Suspense, use, useActionState, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KROGER_CART_URL } from "@/lib/kroger/approval";
import type { GroceryItem } from "@/lib/groceries";
import type { GroceryProductMatch, MatchedProduct } from "@/lib/kroger/grocery-match";
import { packagesNeeded } from "@/lib/shopping";
import { cn, sentenceCase } from "@/lib/utils";
import { addApprovedGroceries, type CartFormState } from "./actions";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function productPrice(product: MatchedProduct | null, packages: number) {
  const price = product?.promoPrice ?? product?.price;
  return price == null ? null : money.format(price * packages);
}

/**
 * The products the user has reviewed. Checked ones are approved for the
 * Kroger cart; unchecked ones are left out. Unmatched ingredients can't be checked.
 * The store search streams in, so the grocery list doesn't wait for it.
 */
export function KrogerCart({
  planId,
  matches,
  connected,
  listed,
}: {
  planId: string;
  /** Null until a Kroger store is chosen. */
  matches: Promise<GroceryProductMatch[]> | null;
  connected: boolean;
  /** What's on the grocery list, with the amounts still to buy. Only these go to the cart. */
  listed: readonly GroceryItem[];
}) {
  if (!matches) {
    return (
      <Card className="p-6">
        <h2 className="font-display text-lg font-medium">Kroger cart</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Choose your Kroger store, then review the matched products here before anything is added
          to your cart.
        </p>
        <a href="/settings/kroger" className={cn(buttonVariants({ size: "sm" }), "mt-4")}>
          Choose a store
        </a>
      </Card>
    );
  }

  return (
    <Suspense
      fallback={
        <Card className="p-6" aria-busy>
          <h2 className="font-display text-lg font-medium">Kroger cart</h2>
          <p className="mt-2 text-sm text-muted-foreground">Finding products at your store…</p>
          <Skeleton className="mt-4 h-24" />
        </Card>
      }
    >
      {/* Keyed by plan, so a new plan's products start out approved. */}
      <ProductReview
        key={planId}
        planId={planId}
        matches={matches}
        connected={connected}
        listed={listed}
      />
    </Suspense>
  );
}

function ProductReview({
  planId,
  matches: matchesPromise,
  connected,
  listed,
}: {
  planId: string;
  matches: Promise<GroceryProductMatch[]>;
  connected: boolean;
  listed: readonly GroceryItem[];
}) {
  // The search covers the whole week, so items put back from the pantry have
  // products too; only what's on the list right now is offered.
  const toBuy = new Map(listed.map((item) => [item.name, item.amounts]));
  const matches = use(matchesPromise).filter((match) => toBuy.has(match.name));
  const matched = matches.filter((match) => match.product);
  const unmatched = matches.filter((match) => !match.product);
  // Everything starts approved, including items added to the list later.
  const [rejected, setRejected] = useState(() => new Set<string>());
  // What the user switched to for each ingredient, by UPC. Unset means our pick.
  const [picked, setPicked] = useState(() => new Map<string, string>());
  // Which ingredient's other products are showing, if any.
  const [replacing, setReplacing] = useState<string | null>(null);

  /** The product this ingredient will be bought as: the user's pick, or ours. */
  const productFor = (match: GroceryProductMatch) =>
    match.alternatives.find((product) => product.upc === picked.get(match.name)) ?? match.product;

  const choose = (name: string, upc: string) => {
    setPicked((current) => new Map(current).set(name, upc));
    setReplacing(null);
  };

  // How many of each product cover what's left to buy; the server works it out again.
  const packages = (match: GroceryProductMatch) =>
    packagesNeeded(toBuy.get(match.name) ?? [], productFor(match)?.size ?? null);
  const [state, formAction, pending] = useActionState<CartFormState, FormData>(
    addApprovedGroceries,
    {},
  );

  const chosen = matched.filter((match) => !rejected.has(match.name) && match.product);
  const payload = chosen.map((match) => ({ name: match.name, upc: productFor(match)!.upc }));

  const toggle = (name: string) => {
    setRejected((current) => {
      const next = new Set(current);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  };

  return (
    <Card className="p-6">
      <h2 className="font-display text-lg font-medium">Kroger cart</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Approve the products to send. Anything you uncheck, or that has no match, stays out of the
        cart. Checkout happens on Kroger.
      </p>

      {matched.length > 0 && (
        <ul aria-label="Products to approve" className="mt-4 divide-y">
          {matched.map((match) => {
            const product = productFor(match);
            const checked = !rejected.has(match.name);
            const count = packages(match);
            const price = productPrice(product, count);
            return (
              <li key={match.name}>
                <div className="flex items-start gap-3 py-3">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(match.name)}
                      className="mt-0.5 size-4 accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium wrap-anywhere">
                        {sentenceCase(match.name)}
                      </span>
                      <span className="mt-0.5 block text-xs wrap-anywhere text-muted-foreground">
                        {count > 1 && (
                          <span className="font-medium text-foreground">{count} × </span>
                        )}
                        {[product?.brand, product?.name, product?.size].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {price && (
                      <span className="shrink-0 text-sm font-medium text-primary tabular-nums">
                        {price}
                      </span>
                    )}
                  </label>
                  {match.alternatives.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-expanded={replacing === match.name}
                      onClick={() => setReplacing(replacing === match.name ? null : match.name)}
                    >
                      Replace
                    </Button>
                  )}
                </div>

                {replacing === match.name && (
                  <fieldset className="mb-3 animate-fade-up space-y-1 rounded-2xl bg-secondary p-2">
                    <legend className="sr-only">Other products for {match.name}</legend>
                    {[match.product!, ...match.alternatives].map((option) => (
                      <label
                        key={option.upc}
                        className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-card"
                      >
                        <input
                          type="radio"
                          name={`product-${match.name}`}
                          checked={product?.upc === option.upc}
                          onChange={() => choose(match.name, option.upc)}
                          className="size-4 accent-primary"
                        />
                        <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                          {[option.brand, option.name, option.size].filter(Boolean).join(" · ")}
                        </span>
                        <span className="shrink-0 text-sm tabular-nums">
                          {productPrice(option, 1)}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {unmatched.length > 0 && (
        <div className="mt-4 rounded-2xl bg-saffron-soft px-4 py-3 text-sm text-saffron-ink">
          <p className="font-medium">
            {unmatched.length === 1
              ? "1 item still needs a product"
              : `${unmatched.length} items still need a product`}
          </p>
          <p className="mt-1">
            {unmatched.map((match) => sentenceCase(match.name)).join(", ")}. These won&apos;t be
            added.
          </p>
        </div>
      )}

      {state.error && !pending && (
        <p role="alert" className="mt-4 text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
      {state.added != null && !pending && (
        <p role="status" className="mt-4 text-sm text-sage-ink">
          Added {state.added} {state.added === 1 ? "product" : "products"} to your Kroger cart.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {connected ? (
          <form action={formAction}>
            <input type="hidden" name="planId" value={planId} />
            <input type="hidden" name="items" value={JSON.stringify(payload)} />
            <Button type="submit" size="sm" disabled={pending || payload.length === 0}>
              {pending ? <Loader2 className="animate-spin" /> : <ShoppingCart aria-hidden="true" />}
              {pending ? "Adding…" : `Add ${payload.length} to cart`}
            </Button>
          </form>
        ) : (
          <a href="/api/kroger/connect?next=/groceries" className={buttonVariants({ size: "sm" })}>
            Connect Kroger
          </a>
        )}
        {state.added != null && (
          <a
            href={KROGER_CART_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Review cart on Kroger <ExternalLink aria-hidden="true" />
          </a>
        )}
      </div>
    </Card>
  );
}
