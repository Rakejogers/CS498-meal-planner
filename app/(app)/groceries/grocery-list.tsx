"use client";

import { Check, Copy, PackageCheck, Plus, RotateCcw, Undo2 } from "lucide-react";
import { Suspense, use, useId, useMemo, useState, useSyncExternalStore } from "react";
import { AisleTile } from "@/components/aisle-tile";
import { MealNumber } from "@/components/meal-number";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  AISLE_LABELS,
  formatGroceryAmount,
  groceryListText,
  groupByAisle,
  type GroceryAmount,
} from "@/lib/groceries";
import type { GroceryProductMatch } from "@/lib/kroger/grocery-match";
import { amountToBuy, needsBuying, type ShoppingItem } from "@/lib/shopping";
import { cn, sentenceCase } from "@/lib/utils";
import { KrogerCart } from "./kroger-cart";
import { StoreTrip } from "./store-trip";

/** A shopping item as it shows on the list: amounts are what's left to buy. */
export type ListedItem = ShoppingItem & {
  /** True when the pantry covered it and the user put it back on the list. */
  added: boolean;
};

const amounts = (list: readonly GroceryAmount[]) => list.map(formatGroceryAmount).join(" + ");

/**
 * The week's grocery list after the pantry. What the pantry covers moves to
 * "Already in your kitchen", what it's short shows only the rest, and what it
 * can't vouch for waits under "Check your kitchen". Either can be put back.
 */
export function GroceryList({
  planId,
  meals,
  items,
  matches,
  krogerConnected,
  storeTrip,
}: {
  planId: string;
  /** Titles of the plan's dinners, in order. */
  meals: string[];
  items: ShoppingItem[];
  /** Null until a Kroger store is chosen. Then one match, or none, per ingredient. */
  matches: Promise<GroceryProductMatch[]> | null;
  krogerConnected: boolean;
  /** For putting a store trip in the pantry; null while one waits for review. */
  storeTrip: { stockedOn: string | null } | null;
}) {
  const [inBasket, setInBasket] = useStoredSet(BASKET_PREFIX, planId);
  // Items the pantry covers (or might) that the user wants to buy anyway.
  const [extras, setExtras] = useStoredSet(EXTRAS_PREFIX, planId);
  const [copyStatus, setCopyStatus] = useState("");

  const listed = useMemo(
    () =>
      items
        .filter((item) => needsBuying(item) || extras.has(item.name))
        .map((item): ListedItem => ({
          ...item,
          amounts: amountToBuy(item),
          added: !needsBuying(item),
        })),
    [items, extras],
  );
  const toCheck = items.filter((item) => item.status === "check" && !extras.has(item.name));
  const inKitchen = items.filter((item) => item.status === "have" && !extras.has(item.name));
  const groups = useMemo(() => groupByAisle(listed), [listed]);

  const done = listed.filter((item) => inBasket.has(item.name)).length;
  const left = listed.filter((item) => !inBasket.has(item.name));

  const toggleIn = (set: Set<string>, save: (next: Set<string>) => void) => (name: string) => {
    const next = new Set(set);
    if (!next.delete(name)) next.add(name);
    save(next);
  };
  const toggleBasket = toggleIn(inBasket, setInBasket);
  const toggleExtra = toggleIn(extras, setExtras);

  async function copyList() {
    try {
      await navigator.clipboard.writeText(groceryListText(left.length ? left : listed));
      setCopyStatus(done && left.length ? "Copied what's left to buy." : "Grocery list copied.");
    } catch {
      setCopyStatus("Couldn't copy the list. You can select and copy the items instead.");
    }
  }

  return (
    <div className="mt-9 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <aside className="space-y-5 lg:sticky lg:top-24 lg:order-last">
        {listed.length > 0 && (
          <KrogerCart
            planId={planId}
            matches={matches}
            connected={krogerConnected}
            listed={listed}
          />
        )}
        {listed.length > 0 && (
          <Card className="p-6">
            <p className="text-sm font-medium text-muted-foreground">In your basket</p>
            <p className="mt-1 font-display text-4xl font-medium tabular-nums">
              {done}
              <span className="text-2xl text-muted-foreground"> / {listed.length}</span>
            </p>
            <div
              role="progressbar"
              aria-label="Items in your basket"
              aria-valuemin={0}
              aria-valuemax={listed.length}
              aria-valuenow={done}
              className="mt-4 h-2 overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{ width: `${(done / listed.length) * 100}%` }}
              />
            </div>
            {done === listed.length && (
              <p className="mt-3 animate-fade-up text-sm font-medium text-sage-ink">
                Everything&apos;s in the basket. Enjoy the week!
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={copyList}>
                <Copy aria-hidden="true" /> Copy list
              </Button>
              {done > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => setInBasket(new Set())}
                >
                  <RotateCcw aria-hidden="true" /> Start over
                </Button>
              )}
            </div>
            <p role="status" className="mt-3 text-sm text-primary empty:hidden">
              {copyStatus}
            </p>
          </Card>
        )}

        {storeTrip && listed.length > 0 && (
          <StoreTrip
            planId={planId}
            names={listed.map((item) => item.name)}
            stockedOn={storeTrip.stockedOn}
          />
        )}

        <DinnersKey meals={meals} className="hidden lg:block" />
      </aside>

      <div className="space-y-8">
        {toCheck.length > 0 && (
          <PantrySection
            title="Check your kitchen"
            hint="These are in your pantry, but we can't tell if there's enough. Add any you're short on."
            tone="check"
            items={toCheck}
            action="Add to list"
            onAction={toggleExtra}
          />
        )}

        {listed.length === 0 && (
          <Card className="flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
            <span
              aria-hidden
              className="grid size-14 shrink-0 place-items-center rounded-3xl bg-sage-soft text-sage-ink"
            >
              <PackageCheck className="size-6" />
            </span>
            <div>
              <h2 className="font-display text-xl font-medium">Nothing to buy this week.</h2>
              <p className="mt-1 text-muted-foreground">Your pantry has what these dinners need.</p>
            </div>
          </Card>
        )}

        {groups.map(({ aisle, items }, index) => {
          const label = AISLE_LABELS[aisle];
          const aisleDone = items.filter((item) => inBasket.has(item.name)).length;
          return (
            <section
              key={aisle}
              aria-labelledby={`aisle-${aisle}`}
              className="animate-fade-up"
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <div className="mb-3 flex items-center gap-3">
                <AisleTile aisle={aisle} />
                <h2 id={`aisle-${aisle}`} className="font-display text-xl font-medium">
                  {label}
                </h2>
                <span className="ml-auto text-sm text-muted-foreground tabular-nums">
                  {aisleDone ? `${aisleDone} of ${items.length}` : items.length}
                </span>
              </div>
              <Card className="overflow-hidden">
                <ul aria-label={label} className="divide-y">
                  {items.map((item) => (
                    <GroceryRow
                      key={item.name}
                      item={item}
                      meals={meals}
                      checked={inBasket.has(item.name)}
                      matches={matches}
                      onToggle={() => toggleBasket(item.name)}
                      onUndoAdd={() => toggleExtra(item.name)}
                    />
                  ))}
                </ul>
              </Card>
            </section>
          );
        })}

        {inKitchen.length > 0 && (
          <PantrySection
            title="Already in your kitchen"
            hint="Your pantry covers these, so they're off the list."
            tone="have"
            items={inKitchen}
            action="Buy anyway"
            onAction={toggleExtra}
          />
        )}

        {/* On small screens the key follows the list instead of pushing it down. */}
        <DinnersKey meals={meals} className="lg:hidden" />
      </div>
    </div>
  );
}

/** Items the pantry covers or might cover, each with a way to put it on the list. */
function PantrySection({
  title,
  hint,
  tone,
  items,
  action,
  onAction,
}: {
  title: string;
  hint: string;
  tone: "have" | "check";
  items: ShoppingItem[];
  action: string;
  onAction: (name: string) => void;
}) {
  const headingId = useId();
  const Icon = tone === "have" ? PackageCheck : Check;
  return (
    <section aria-labelledby={headingId} className="animate-fade-up">
      <Card
        className={cn("overflow-hidden", tone === "have" ? "border-sage/30" : "border-saffron/40")}
      >
        <div
          className={cn(
            "flex items-start gap-3 px-5 py-4",
            tone === "have" ? "bg-sage-soft/60" : "bg-saffron-soft/60",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-xl bg-card",
              tone === "have" ? "text-sage-ink" : "text-saffron-ink",
            )}
          >
            <Icon className="size-4.5" />
          </span>
          <div>
            <h2 id={headingId} className="font-display text-xl font-medium">
              {title}{" "}
              <span className="text-base text-muted-foreground tabular-nums">({items.length})</span>
            </h2>
            <p className="text-sm text-muted-foreground">{hint}</p>
          </div>
        </div>
        <ul aria-labelledby={headingId} className="divide-y">
          {items.map((item) => (
            <li key={item.name} className="flex items-center gap-3 px-5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">{sentenceCase(item.name)}</span>
                <span className="block text-sm text-muted-foreground">
                  Need {amounts(item.amounts)}
                  {item.pantry &&
                    ` · you have ${formatGroceryAmount(item.pantry)}${item.pantry.state === "unsure" ? " (not sure)" : ""}`}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => onAction(item.name)}
                aria-label={`${action}: ${item.name}`}
              >
                <Plus aria-hidden /> {action}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

/** The plan's dinners with their numbers, so an item's dots can be read. */
function DinnersKey({ meals, className }: { meals: string[]; className?: string }) {
  const headingId = useId();
  return (
    <div className={cn("space-y-4", className)}>
      <Card className="p-6">
        <h2 id={headingId} className="font-display text-lg font-medium">
          This week&apos;s dinners
        </h2>
        <ol aria-labelledby={headingId} className="mt-4 space-y-3">
          {meals.map((title, position) => (
            <li key={position} className="flex items-start gap-3 text-sm leading-snug">
              <MealNumber position={position} size="sm" className="mt-px" />
              <span className="min-w-0 wrap-anywhere">{title}</span>
            </li>
          ))}
        </ol>
      </Card>
      <p className="px-1 text-xs leading-relaxed text-muted-foreground">
        Amounts are what the dinners still need after your pantry. Weight and volume stay separate;
        cups and spoons are US measures.
      </p>
    </div>
  );
}

/** The store product matched to one ingredient, once the search is back. */
function ProductNote({ matches, name }: { matches: Promise<GroceryProductMatch[]>; name: string }) {
  const product = use(matches).find((match) => match.name === name)?.product;
  if (!product) {
    return <span className="mt-0.5 block text-xs text-saffron-ink">No product match yet</span>;
  }
  return (
    <span className="mt-0.5 block text-xs wrap-anywhere text-muted-foreground">
      {product.name}
      {product.size ? ` · ${product.size}` : ""}
    </span>
  );
}

function GroceryRow({
  item,
  meals,
  checked,
  matches,
  onToggle,
  onUndoAdd,
}: {
  item: ListedItem;
  meals: string[];
  checked: boolean;
  /** Null when product matching isn't run. */
  matches: Promise<GroceryProductMatch[]> | null;
  onToggle: () => void;
  /** Takes an item the user put back on the list off it again. */
  onUndoAdd: () => void;
}) {
  return (
    <li className="flex items-center pr-5 transition-colors hover:bg-secondary/50">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 py-3.5 pl-5">
        <span className="relative grid size-5 shrink-0 place-items-center">
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            className="peer size-5 cursor-pointer appearance-none rounded-md border-2 border-input bg-card transition-colors outline-none checked:border-primary checked:bg-primary focus-visible:ring-4 focus-visible:ring-ring/20"
          />
          {checked && (
            <Check
              aria-hidden
              strokeWidth={3}
              className="pointer-events-none absolute size-3.5 animate-pop-in text-primary-foreground"
            />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block font-medium wrap-anywhere transition-colors",
              checked && "text-muted-foreground line-through decoration-muted-foreground/60",
            )}
          >
            {sentenceCase(item.name)}
          </span>
          {item.status === "partial" && item.pantry && (
            <span className="mt-0.5 block text-xs text-sage-ink">
              You have {formatGroceryAmount(item.pantry)}, so this is just the rest
            </span>
          )}
          {item.added && (
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Added back from your pantry
            </span>
          )}
          {matches && (
            <Suspense>
              <ProductNote matches={matches} name={item.name} />
            </Suspense>
          )}
          <span className="mt-1 flex flex-wrap gap-1">
            {item.meals.map((position) => (
              <MealNumber key={position} position={position} size="sm" />
            ))}
            <span className="sr-only">
              , for {item.meals.map((position) => meals[position]).join(", ")}
            </span>
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 text-right font-medium tabular-nums transition-colors",
            checked ? "text-muted-foreground" : "text-primary",
          )}
        >
          {amounts(item.amounts)}
        </span>
      </label>
      {item.added && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-2 ml-1 shrink-0 text-muted-foreground"
          onClick={onUndoAdd}
          aria-label={`Take ${item.name} off the list`}
        >
          <Undo2 />
        </Button>
      )}
    </li>
  );
}

// What's already in the basket, and what the user put back on the list from
// the pantry, per plan, kept in this browser so it survives a reload in the
// store. A new plan starts empty.
const BASKET_PREFIX = "plantry:basket:";
const EXTRAS_PREFIX = "plantry:extras:";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readSet(raw: string | null) {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return new Set(Array.isArray(value) ? value.filter((name) => typeof name === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function useStoredSet(prefix: string, planId: string) {
  const key = prefix + planId;
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null,
  );
  const set = useMemo(() => readSet(raw), [raw]);

  const save = (next: Set<string>) => {
    try {
      // Older plans' lists are no longer needed.
      for (const stored of Object.keys(localStorage)) {
        if (stored.startsWith(prefix) && stored !== key) localStorage.removeItem(stored);
      }
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // Storage can be unavailable (private browsing); the list just won't persist.
    }
    listeners.forEach((listener) => listener());
  };

  return [set, save] as const;
}
