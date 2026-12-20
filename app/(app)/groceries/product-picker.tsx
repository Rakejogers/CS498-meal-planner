"use client";

import { Check, PackageX, ShoppingBasket, Undo2, X } from "lucide-react";
import { Suspense, use, useEffect, useId, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatGroceryAmount } from "@/lib/groceries";
import type { GroceryProductMatch, MatchedProduct } from "@/lib/kroger/grocery-match";
import { cartLine, priceOf } from "@/lib/kroger/review";
import { packagesNeeded } from "@/lib/shopping";
import { cn, sentenceCase } from "@/lib/utils";
import type { ListedItem } from "./grocery-list";

export const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Brand and name, without the brand twice when Kroger's name already starts with it. */
export function productLabel({ brand, name }: Pick<MatchedProduct, "brand" | "name">) {
  return brand && !plain(name).startsWith(plain(brand)) ? `${brand} ${name}` : name;
}

/** Kroger's photo of a product on a white tile, or a basket when it has none. Decorative. */
export function ProductThumb({
  product,
  className,
}: {
  product: Pick<MatchedProduct, "imageUrl"> | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-2xl border bg-white text-muted-foreground",
        className,
      )}
    >
      {product?.imageUrl ? (
        // Kroger's own CDN, already sized; next/image would only re-encode it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-contain p-1"
        />
      ) : (
        <ShoppingBasket className="size-1/3" />
      )}
    </span>
  );
}

/**
 * The products Kroger found for one grocery item, with photos and prices, to
 * pick which one goes in the cart or leave the item out.
 */
export function ProductPicker({
  item,
  meals,
  matches,
  pick,
  skipped,
  onPick,
  onSkippedChange,
  onClose,
}: {
  item: ListedItem;
  /** Titles of the plan's dinners, in order. */
  meals: string[];
  matches: Promise<GroceryProductMatch[]>;
  pick: string | undefined;
  skipped: boolean;
  onPick: (upc: string) => void;
  onSkippedChange: (skipped: boolean) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const close = () => dialog.current?.close();

  const forDinners = item.meals.map((position) => meals[position]).filter(Boolean);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-hint`}
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself.
      onClick={(event) => event.target === dialog.current && close()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg animate-fade-up flex-col overflow-hidden rounded-3xl border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-foreground/30 backdrop:backdrop-blur-[2px] open:flex"
    >
      <div className="flex items-start gap-3 border-b px-6 pt-6 pb-5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Choose a product
          </p>
          <h2 id={`${id}-title`} className="mt-1 font-display text-2xl font-medium wrap-anywhere">
            {sentenceCase(item.name)}
          </h2>
          <p id={`${id}-hint`} className="mt-1 text-sm text-muted-foreground">
            You need{" "}
            <span className="font-medium text-foreground">
              {item.amounts.map(formatGroceryAmount).join(" + ")}
            </span>
            {forDinners.length > 0 && <> for {forDinners.join(", ")}</>}.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mt-1 -mr-2 shrink-0 text-muted-foreground"
          onClick={close}
          aria-label="Close"
        >
          <X />
        </Button>
      </div>

      <Suspense fallback={<OptionsLoading />}>
        <Options
          item={item}
          matches={matches}
          pick={pick}
          skipped={skipped}
          onPick={(upc) => {
            onPick(upc);
            close();
          }}
          onSkippedChange={(next) => {
            onSkippedChange(next);
            close();
          }}
        />
      </Suspense>
    </dialog>
  );
}

function OptionsLoading() {
  return (
    <div aria-busy className="space-y-2 p-4">
      <p className="sr-only">Finding products at your store…</p>
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-4 rounded-2xl p-2">
          <Skeleton className="size-20 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4 rounded-md" />
            <Skeleton className="h-3 w-1/3 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Options({
  item,
  matches,
  pick,
  skipped,
  onPick,
  onSkippedChange,
}: {
  item: ListedItem;
  matches: Promise<GroceryProductMatch[]>;
  pick: string | undefined;
  skipped: boolean;
  onPick: (upc: string) => void;
  onSkippedChange: (skipped: boolean) => void;
}) {
  const match = use(matches).find((entry) => entry.name === item.name);
  const line = cartLine(item.amounts, match, pick, skipped);

  if (!line.product) {
    return (
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <span className="grid size-14 place-items-center rounded-3xl bg-saffron-soft text-saffron-ink">
          <PackageX className="size-6" aria-hidden />
        </span>
        <p className="mt-4 font-display text-xl font-medium">Not at your store</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          Kroger didn&apos;t find a match for this. It stays off the cart, so pick it up in person.
        </p>
      </div>
    );
  }

  return (
    <>
      <div
        role="radiogroup"
        aria-label={`Products for ${item.name}`}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3 sm:p-4"
      >
        {line.options.map((option, index) => {
          const selected = option.upc === line.product?.upc;
          const packages = packagesNeeded(item.amounts, option.size);
          const unit = priceOf(option);
          return (
            <button
              key={option.upc}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onPick(option.upc)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-2.5 pr-3 text-left transition-colors outline-none focus-visible:ring-4 focus-visible:ring-ring/20 sm:gap-4 sm:pr-4",
                selected
                  ? "border-primary bg-accent/60"
                  : "border-transparent hover:border-border hover:bg-secondary/60",
              )}
            >
              <ProductThumb product={option} className="size-16 sm:size-20" />
              <span className="min-w-0 flex-1">
                {option.brand && (
                  <span className="block text-xs font-medium text-muted-foreground">
                    {option.brand}
                  </span>
                )}
                <span className="line-clamp-2 text-sm font-medium wrap-anywhere">
                  {option.name}
                </span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {option.size && <Badge>{option.size}</Badge>}
                  {index === 0 && <Badge tone="sage">Best match</Badge>}
                  {option.promoPrice != null && <Badge tone="tomato">On sale</Badge>}
                  {!option.inStock && <Badge tone="saffron">Out of stock</Badge>}
                </span>
              </span>
              <span className="shrink-0 text-right">
                {unit != null ? (
                  <>
                    <span className="block font-medium tabular-nums">
                      {money.format(unit * packages)}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {packages > 1 ? `${packages} × ${money.format(unit)}` : "each"}
                    </span>
                    {option.promoPrice != null && option.price != null && (
                      <span className="block text-xs text-muted-foreground tabular-nums line-through">
                        {money.format(option.price * packages)}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">No price</span>
                )}
              </span>
              <span
                aria-hidden
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors",
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-input",
                )}
              >
                {selected && <Check className="size-3.5 animate-pop-in" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4">
        <p className="text-sm text-muted-foreground">
          {skipped ? "Left out of your cart." : "Tap a product to use it instead."}
        </p>
        <Button
          type="button"
          variant={skipped ? "default" : "outline"}
          size="sm"
          onClick={() => onSkippedChange(!skipped)}
        >
          {skipped ? <Undo2 aria-hidden /> : <PackageX aria-hidden />}
          {skipped ? "Put back in cart" : "Leave out of cart"}
        </Button>
      </div>
    </>
  );
}
