"use client";

import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  PackageCheck,
  Plus,
  ShoppingCart,
  Store,
  Undo2,
} from "lucide-react";
import { Suspense, use, useId, useMemo, useState } from "react";
import { AisleTile } from "@/components/aisle-tile";
import { MealNumber } from "@/components/meal-number";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AISLE_LABELS,
  formatGroceryAmount,
  groceryListText,
  groupByAisle,
  type GroceryAmount,
} from "@/lib/groceries";
import type { GroceryProductMatch } from "@/lib/kroger/grocery-match";
import { cartLine } from "@/lib/kroger/review";
import { amountToBuy, needsBuying, type ShoppingItem } from "@/lib/shopping";
import { cn, sentenceCase } from "@/lib/utils";
import { KrogerCart } from "./kroger-cart";
import { money, ProductPicker, productLabel, ProductThumb } from "./product-picker";
import { StoreTrip } from "./store-trip";
import { useShopMode, useStoredPicks, useStoredSet, type ShopMode } from "./use-stored";

/** A shopping item as it shows on the list: amounts are what's left to buy. */
export type ListedItem = ShoppingItem & {
  /** True when the pantry covered it and the user put it back on the list. */
  added: boolean;
};

const amounts = (list: readonly GroceryAmount[]) => list.map(formatGroceryAmount).join(" + ");

const BASKET_PREFIX = "plantry:basket:";
const EXTRAS_PREFIX = "plantry:extras:";
const PICKS_PREFIX = "plantry:picks:";
const SKIPPED_PREFIX = "plantry:skipped:";

/**
 * The week's grocery list after the pantry, shopped one of two ways: ordered
 * from Kroger, where each item shows the product it'll be bought as and taps
 * open the other choices, or in a store, where items are checked off. What the
 * pantry covers moves to "Already in your kitchen", and what it can't vouch
 * for waits under "Check your kitchen". Either can be put back.
 */
export function GroceryList({
  planId,
  meals,
  items,
  matches,
  kroger,
  storeTrip,
}: {
  planId: string;
  /** Titles of the plan's dinners, in order. */
  meals: string[];
  items: ShoppingItem[];
  /** Null until a Kroger store is chosen. Then one match, or none, per ingredient. */
  matches: Promise<GroceryProductMatch[]> | null;
  /** Null when this server can't talk to Kroger at all. */
  kroger: { connected: boolean; store: string | null } | null;
  /** For putting a store trip in the pantry; `canRecord` is false while one waits for review. */
  storeTrip: { stockedOn: string | null; canRecord: boolean };
}) {
  const [inBasket, setInBasket] = useStoredSet(BASKET_PREFIX, planId);
  // Items the pantry covers (or might) that the user wants to buy anyway.
  const [extras, setExtras] = useStoredSet(EXTRAS_PREFIX, planId);
  const [picks, setPicks] = useStoredPicks(PICKS_PREFIX, planId);
  const [skipped, setSkipped] = useStoredSet(SKIPPED_PREFIX, planId);
  const [storedMode, setMode] = useShopMode();
  const [picking, setPicking] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");

  // Kroger first once a store is chosen, until the user says otherwise.
  const mode: ShopMode = !kroger ? "store" : (storedMode ?? (matches ? "kroger" : "store"));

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

  const toggle = (set: ReadonlySet<string>, save: (next: Set<string>) => void, name: string) => {
    const next = new Set(set);
    if (!next.delete(name)) next.add(name);
    save(next);
  };
  const setSkippedFor = (name: string, value: boolean) => {
    const next = new Set(skipped);
    if (value) next.add(name);
    else next.delete(name);
    setSkipped(next);
  };

  async function copyList() {
    const left = listed.filter((item) => !inBasket.has(item.name));
    try {
      await navigator.clipboard.writeText(groceryListText(left.length ? left : listed));
      setCopyStatus(done && left.length ? "Copied what's left to buy." : "Grocery list copied.");
    } catch {
      setCopyStatus("Couldn't copy the list. You can select and copy the items instead.");
    }
  }

  const pickingItem = picking ? listed.find((item) => item.name === picking) : undefined;

  return (
    <div className="mt-8">
      {listed.length > 0 && (
        <div className="flex animate-fade-up flex-wrap items-center gap-x-3 gap-y-2">
          {kroger && <ModeSwitch mode={mode} onChange={setMode} />}
          <Button
            variant="ghost"
            size="sm"
            className="px-3 text-muted-foreground sm:px-4"
            onClick={copyList}
            aria-label="Copy list"
          >
            <Copy aria-hidden="true" />
            <span className="hidden sm:inline">Copy list</span>
          </Button>
          <p role="status" className="basis-full text-sm text-primary empty:hidden sm:basis-auto">
            {copyStatus}
          </p>
        </div>
      )}

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className={cn("min-w-0 space-y-8", listed.length > 0 && "pb-28 lg:pb-0")}>
          {toCheck.length > 0 && (
            <CheckKitchen items={toCheck} onAdd={(name) => toggle(extras, setExtras, name)} />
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
                <p className="mt-1 text-muted-foreground">
                  Your pantry has what these dinners need.
                </p>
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
                    {mode === "store" && aisleDone
                      ? `${aisleDone} of ${items.length}`
                      : items.length}
                  </span>
                </div>
                <Card className="overflow-hidden">
                  <ul aria-label={label} className="divide-y">
                    {items.map((item) =>
                      mode === "kroger" ? (
                        <ProductRow
                          key={item.name}
                          item={item}
                          meals={meals}
                          matches={matches}
                          pick={picks.get(item.name)}
                          skipped={skipped.has(item.name)}
                          onOpen={() => setPicking(item.name)}
                          onUndoAdd={() => toggle(extras, setExtras, item.name)}
                        />
                      ) : (
                        <ChecklistRow
                          key={item.name}
                          item={item}
                          meals={meals}
                          checked={inBasket.has(item.name)}
                          onToggle={() => toggle(inBasket, setInBasket, item.name)}
                          onUndoAdd={() => toggle(extras, setExtras, item.name)}
                        />
                      ),
                    )}
                  </ul>
                </Card>
              </section>
            );
          })}

          {inKitchen.length > 0 && (
            <InKitchen items={inKitchen} onAdd={(name) => toggle(extras, setExtras, name)} />
          )}

          {/* On small screens the key follows the list instead of pushing it down. */}
          <DinnersKey meals={meals} className="lg:hidden" />
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24">
          {listed.length > 0 && (
            // A bar pinned to the bottom on phones; a card beside the list on wide screens.
            <div
              className={cn(
                "fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 px-6 py-3 shadow-[0_-8px_24px_-12px_rgba(28,41,32,0.18)] backdrop-blur-md",
                "pb-[max(0.75rem,env(safe-area-inset-bottom))]",
                "lg:static lg:animate-fade-up lg:rounded-3xl lg:border lg:bg-card lg:p-6 lg:shadow-xs lg:backdrop-blur-none",
              )}
            >
              {mode === "kroger" && kroger ? (
                <KrogerCart
                  planId={planId}
                  matches={matches}
                  connected={kroger.connected}
                  store={kroger.store}
                  listed={listed}
                  picks={picks}
                  skipped={skipped}
                />
              ) : (
                <StoreTrip
                  planId={planId}
                  names={listed.map((item) => item.name)}
                  done={done}
                  stockedOn={storeTrip.stockedOn}
                  canRecord={storeTrip.canRecord}
                  onStartOver={() => setInBasket(new Set())}
                />
              )}
            </div>
          )}
          <DinnersKey meals={meals} className="hidden lg:block" />
        </aside>
      </div>

      {pickingItem && matches && (
        <ProductPicker
          key={pickingItem.name}
          item={pickingItem}
          meals={meals}
          matches={matches}
          pick={picks.get(pickingItem.name)}
          skipped={skipped.has(pickingItem.name)}
          onPick={(upc) => {
            setPicks(new Map(picks).set(pickingItem.name, upc));
            if (skipped.has(pickingItem.name)) setSkippedFor(pickingItem.name, false);
          }}
          onSkippedChange={(value) => setSkippedFor(pickingItem.name, value)}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}

/** Kroger order or in-store checklist. */
function ModeSwitch({ mode, onChange }: { mode: ShopMode; onChange: (mode: ShopMode) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="How you're shopping"
      className="inline-flex rounded-full border bg-card p-1 shadow-xs"
    >
      {(
        [
          {
            value: "kroger",
            label: "Order from Kroger",
            short: "Kroger order",
            icon: ShoppingCart,
          },
          { value: "store", label: "Shop in store", short: "In store", icon: Store },
        ] as const
      ).map(({ value, label, short, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => onChange(value)}
          className={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-4 focus-visible:ring-ring/20",
            mode === value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
        >
          <Icon aria-hidden className="size-4" />
          <span className="sm:hidden">{short}</span>
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** The item's name, dinner dots, and any pantry note: shared by both row kinds. */
function ItemText({
  item,
  meals,
  struck = false,
  compact = false,
  detail,
}: {
  item: ListedItem;
  meals: string[];
  struck?: boolean;
  /** Leaves the dinner dots off on phones, where a product line needs the room. */
  compact?: boolean;
  /** A line under the name, such as the matched product. */
  detail?: React.ReactNode;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className={cn(
            "font-medium wrap-anywhere transition-colors",
            struck && "text-muted-foreground line-through decoration-muted-foreground/60",
          )}
        >
          {sentenceCase(item.name)}
        </span>
        <span className={cn("flex gap-1", compact && "hidden sm:flex")}>
          {item.meals.map((position) => (
            <MealNumber key={position} position={position} size="sm" />
          ))}
        </span>
        <span className="sr-only">
          , for {item.meals.map((position) => meals[position]).join(", ")}
        </span>
      </span>
      {detail}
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
    </span>
  );
}

function UndoAdd({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="-mr-2 ml-1 shrink-0 text-muted-foreground"
      onClick={onClick}
      aria-label={`Take ${name} off the list`}
    >
      <Undo2 />
    </Button>
  );
}

/** In-store: a checkbox per item, with how much to buy. */
function ChecklistRow({
  item,
  meals,
  checked,
  onToggle,
  onUndoAdd,
}: {
  item: ListedItem;
  meals: string[];
  checked: boolean;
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
        <ItemText item={item} meals={meals} struck={checked} />
        <span
          className={cn(
            "shrink-0 text-right font-medium tabular-nums transition-colors",
            checked ? "text-muted-foreground" : "text-primary",
          )}
        >
          {amounts(item.amounts)}
        </span>
      </label>
      {item.added && <UndoAdd name={item.name} onClick={onUndoAdd} />}
    </li>
  );
}

/** Kroger: the product the item will be bought as, with its photo and price. Tap for others. */
function ProductRow({
  item,
  meals,
  matches,
  pick,
  skipped,
  onOpen,
  onUndoAdd,
}: {
  item: ListedItem;
  meals: string[];
  /** Null until a store is chosen. */
  matches: Promise<GroceryProductMatch[]> | null;
  pick: string | undefined;
  skipped: boolean;
  onOpen: () => void;
  onUndoAdd: () => void;
}) {
  const plain = (
    <>
      <AisleTile aisle={item.aisle} className="size-14 rounded-2xl" />
      <ItemText
        item={item}
        meals={meals}
        detail={
          <span className="mt-0.5 block text-sm text-primary tabular-nums">
            {amounts(item.amounts)}
          </span>
        }
      />
    </>
  );

  return (
    <li className="flex items-center pr-3 transition-colors hover:bg-secondary/50 sm:pr-4">
      {matches ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 py-3 pl-4 text-left outline-none focus-visible:bg-secondary/60 focus-visible:ring-4 focus-visible:ring-ring/20 focus-visible:ring-inset sm:pl-5"
        >
          <Suspense fallback={<ProductLoading item={item} meals={meals} />}>
            <ProductMatch
              item={item}
              meals={meals}
              matches={matches}
              pick={pick}
              skipped={skipped}
            />
          </Suspense>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 sm:pl-5">{plain}</div>
      )}
      {item.added && <UndoAdd name={item.name} onClick={onUndoAdd} />}
    </li>
  );
}

function ProductLoading({ item, meals }: { item: ListedItem; meals: string[] }) {
  return (
    <>
      <Skeleton className="size-14 shrink-0 rounded-2xl" />
      <ItemText
        item={item}
        meals={meals}
        detail={
          <span className="mt-1 flex items-center gap-2 text-sm">
            <span className="text-primary tabular-nums">{amounts(item.amounts)}</span>
            <Skeleton className="h-3.5 w-32 max-w-full rounded-md" />
          </span>
        }
      />
    </>
  );
}

function ProductMatch({
  item,
  meals,
  matches,
  pick,
  skipped,
}: {
  item: ListedItem;
  meals: string[];
  matches: Promise<GroceryProductMatch[]>;
  pick: string | undefined;
  skipped: boolean;
}) {
  const match = use(matches).find((entry) => entry.name === item.name);
  const { product, packages, total } = cartLine(item.amounts, match, pick, skipped);

  if (!product) {
    return (
      <>
        <AisleTile aisle={item.aisle} className="size-14 rounded-2xl" />
        <ItemText
          item={item}
          meals={meals}
          detail={
            <span className="mt-0.5 block text-sm">
              <span className="text-primary tabular-nums">{amounts(item.amounts)}</span>
              <span className="text-saffron-ink"> · Not at your store</span>
            </span>
          }
        />
      </>
    );
  }

  return (
    <>
      <ProductThumb
        product={product}
        className={cn("size-14 transition-opacity", skipped && "opacity-40 grayscale")}
      />
      <ItemText
        item={item}
        meals={meals}
        struck={skipped}
        compact
        detail={
          // One line on wide screens; the product gets its own line on phones.
          <span className="mt-0.5 block min-w-0 text-sm text-muted-foreground sm:flex">
            <span className="shrink-0 text-primary tabular-nums">{amounts(item.amounts)}</span>
            <span aria-hidden className="hidden shrink-0 px-1.5 sm:inline">
              ·
            </span>
            <span className="block truncate">
              {packages > 1 && <span className="text-foreground">{packages} × </span>}
              {productLabel(product)}
              {product.size && `, ${product.size}`}
            </span>
          </span>
        }
      />
      <span className="shrink-0 text-right">
        {skipped ? (
          <Badge>Left out</Badge>
        ) : (
          <>
            <span className="block font-medium tabular-nums">
              {total == null ? "—" : money.format(total)}
            </span>
            {product.promoPrice != null && (
              <span className="block text-xs font-medium text-tomato-ink">Sale</span>
            )}
          </>
        )}
      </span>
    </>
  );
}

/** Items the pantry has but can't vouch for. Each can go on the list. */
function CheckKitchen({ items, onAdd }: { items: ShoppingItem[]; onAdd: (name: string) => void }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="animate-fade-up rounded-3xl border border-saffron/40 bg-saffron-soft/40 p-5"
    >
      <h2 id={headingId} className="font-display text-lg font-medium">
        Check your kitchen{" "}
        <span className="text-sm text-muted-foreground tabular-nums">({items.length})</span>
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        These are in your pantry, but we can&apos;t tell if there&apos;s enough. Add any you&apos;re
        short on.
      </p>
      <PantryItems items={items} action="Add to list" onAction={onAdd} className="mt-3" />
    </section>
  );
}

/** What the pantry covers, folded away. Each can be bought anyway. */
function InKitchen({ items, onAdd }: { items: ShoppingItem[]; onAdd: (name: string) => void }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="animate-fade-up">
      <details className="group rounded-3xl border bg-card/60">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-3xl px-5 py-4 outline-none focus-visible:ring-4 focus-visible:ring-ring/20 [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-sage-soft text-sage-ink"
          >
            <PackageCheck className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={headingId} className="font-display text-lg font-medium">
              Already in your kitchen{" "}
              <span className="text-sm text-muted-foreground tabular-nums">({items.length})</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Your pantry covers these, so they&apos;re off the list.
            </p>
          </div>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </summary>
        <PantryItems
          items={items}
          action="Buy anyway"
          onAction={onAdd}
          className="border-t px-5 py-2"
        />
      </details>
    </section>
  );
}

function PantryItems({
  items,
  action,
  onAction,
  className,
}: {
  items: ShoppingItem[];
  action: string;
  onAction: (name: string) => void;
  className?: string;
}) {
  return (
    <ul className={cn("divide-y divide-border/70", className)}>
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium wrap-anywhere">
              {sentenceCase(item.name)}
            </span>
            <span className="block text-xs text-muted-foreground">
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
  );
}

/** The plan's dinners with their numbers, so an item's dots can be read. */
function DinnersKey({ meals, className }: { meals: string[]; className?: string }) {
  const headingId = useId();
  return (
    <div className={cn("space-y-3 px-1", className)}>
      <h2
        id={headingId}
        className="text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        This week&apos;s dinners
      </h2>
      <ol aria-labelledby={headingId} className="space-y-2.5">
        {meals.map((title, position) => (
          <li key={position} className="flex items-start gap-3 text-sm leading-snug">
            <MealNumber position={position} size="sm" className="mt-px" />
            <span className="min-w-0 wrap-anywhere">{title}</span>
          </li>
        ))}
      </ol>
      <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
        Amounts are what the dinners still need after your pantry. Cups and spoons are US measures.
      </p>
    </div>
  );
}
