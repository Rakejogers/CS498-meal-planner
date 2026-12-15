"use client";

import { ExternalLink, Loader2, ShoppingCart, Store } from "lucide-react";
import { Suspense, use, useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { KROGER_CART_URL } from "@/lib/kroger/approval";
import type { GroceryProductMatch } from "@/lib/kroger/grocery-match";
import { cartLine, cartTotals } from "@/lib/kroger/review";
import { cn } from "@/lib/utils";
import { addApprovedGroceries, type CartFormState } from "./actions";
import type { ListedItem } from "./grocery-list";
import { money } from "./product-picker";

/**
 * The Kroger cart's total and its one action. Nothing reaches Kroger until the
 * user presses Add; what they left out, or what has no match, stays off.
 * The store search streams in, so the list doesn't wait for it.
 */
export function KrogerCart({
  planId,
  matches,
  connected,
  store,
  listed,
  picks,
  skipped,
}: {
  planId: string;
  /** Null until a Kroger store is chosen. */
  matches: Promise<GroceryProductMatch[]> | null;
  connected: boolean;
  store: string | null;
  /** What's on the grocery list, with the amounts still to buy. Only these go to the cart. */
  listed: readonly ListedItem[];
  picks: ReadonlyMap<string, string>;
  skipped: ReadonlySet<string>;
}) {
  if (!matches) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 lg:block">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-medium">Order from Kroger</h2>
          <p className="mt-1 text-sm text-muted-foreground lg:mt-2 lg:leading-relaxed">
            Choose your store to see products, photos, and prices for this list.
          </p>
        </div>
        <a href="/settings/kroger" className={cn(buttonVariants({ size: "sm" }), "lg:mt-4")}>
          <Store aria-hidden /> Choose a store
        </a>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <CartShell store={store} aria-busy>
          <Skeleton className="h-8 w-28 rounded-lg lg:h-10" />
          <p className="mt-1 text-xs text-muted-foreground lg:text-sm">
            Finding products at your store…
          </p>
          <Button size="sm" disabled className="shrink-0 lg:mt-5 lg:w-full">
            <ShoppingCart aria-hidden /> Add to cart
          </Button>
        </CartShell>
      }
    >
      <CartTotal
        planId={planId}
        matches={matches}
        connected={connected}
        store={store}
        listed={listed}
        picks={picks}
        skipped={skipped}
      />
    </Suspense>
  );
}

/** Heading and store, on wide screens; on phones the bar shows just the total and button. */
function CartShell({
  store,
  children,
  ...props
}: {
  store: string | null;
  children: React.ReactNode;
  "aria-busy"?: boolean;
}) {
  return (
    <div {...props}>
      <div className="hidden lg:block">
        <h2 className="font-display text-lg font-medium">Kroger cart</h2>
        {store && <p className="mt-0.5 truncate text-xs text-muted-foreground">{store}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:mt-4 lg:block">{children}</div>
    </div>
  );
}

function CartTotal({
  planId,
  matches: matchesPromise,
  connected,
  store,
  listed,
  picks,
  skipped,
}: {
  planId: string;
  matches: Promise<GroceryProductMatch[]>;
  connected: boolean;
  store: string | null;
  listed: readonly ListedItem[];
  picks: ReadonlyMap<string, string>;
  skipped: ReadonlySet<string>;
}) {
  const [state, formAction, pending] = useActionState<CartFormState, FormData>(
    addApprovedGroceries,
    {},
  );
  // The search covers the whole week, so items put back from the pantry have
  // products too; only what's on the list right now goes to the cart.
  const matches = new Map(use(matchesPromise).map((match) => [match.name, match]));
  const lines = listed.map((item) => ({
    name: item.name,
    ...cartLine(item.amounts, matches.get(item.name), picks.get(item.name), skipped.has(item.name)),
  }));
  const { count, total, unpriced, unmatched } = cartTotals(lines);
  const left = lines.filter((line) => line.product && !line.inCart).length;
  const payload = lines
    .filter((line) => line.inCart)
    .map((line) => ({ name: line.name, upc: line.product!.upc }));

  const notes = [
    left > 0 && `${left} left out`,
    unmatched > 0 && `${unmatched} not at your store`,
    unpriced > 0 && `${unpriced} without a price`,
  ].filter(Boolean);

  return (
    <CartShell store={store}>
      <div className="min-w-0 flex-1">
        <p className="font-display text-2xl font-medium tabular-nums lg:text-4xl">
          {money.format(total)}
        </p>
        <p className="text-xs text-muted-foreground lg:mt-1 lg:text-sm">
          Estimated for {count} {count === 1 ? "product" : "products"}
        </p>
        {notes.length > 0 && (
          <p className="mt-2 hidden text-xs text-saffron-ink lg:block">{notes.join(" · ")}</p>
        )}
      </div>

      {connected ? (
        <form action={formAction} className="shrink-0 lg:mt-5">
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="items" value={JSON.stringify(payload)} />
          <Button
            type="submit"
            size="sm"
            disabled={pending || payload.length === 0}
            className="lg:h-11 lg:w-full"
          >
            {pending ? <Loader2 className="animate-spin" /> : <ShoppingCart aria-hidden="true" />}
            {pending ? "Adding…" : `Add ${payload.length} to cart`}
          </Button>
        </form>
      ) : (
        <a
          href="/api/kroger/connect?next=/groceries"
          className={cn(buttonVariants({ size: "sm" }), "shrink-0 lg:mt-5 lg:h-11 lg:w-full")}
        >
          Connect Kroger
        </a>
      )}

      {state.error && !pending && (
        <p role="alert" className="basis-full text-sm text-tomato-ink lg:mt-3">
          {state.error}
        </p>
      )}
      {state.added != null && !pending && (
        <p role="status" className="basis-full text-sm text-sage-ink lg:mt-3">
          Added {state.added} {state.added === 1 ? "product" : "products"} to your Kroger cart.{" "}
          <a
            href={KROGER_CART_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
          >
            Review it on Kroger <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </p>
      )}
      <p className="mt-4 hidden text-xs leading-relaxed text-muted-foreground lg:block">
        Tap any item to see other products. Nothing goes to Kroger until you add it, and you check
        out there.
      </p>
    </CartShell>
  );
}
