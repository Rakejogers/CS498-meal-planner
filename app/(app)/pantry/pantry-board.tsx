"use client";

import { ChevronRight, Loader2, PenLine, Refrigerator, Trash2, X } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { AisleTile } from "@/components/aisle-tile";
import { KitchenCapture } from "@/components/kitchen-capture";
import { PantryStateBadge } from "@/components/pantry-state-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AISLE_LABELS, formatGroceryAmount } from "@/lib/groceries";
import { addDays, AISLES, UNITS } from "@/lib/meal-plan";
import { PANTRY_STATES, type PantryItem } from "@/lib/pantry";
import { cn, sentenceCase } from "@/lib/utils";
import {
  addPantryItems,
  createPantryItem,
  removePantryItem,
  savePantryItem,
  type AddPantryState,
  type PantryFormState,
} from "./actions";

/** Days before its date that an item counts as "use soon". */
const USE_SOON_DAYS = 3;

const fieldClass =
  "h-12 w-full rounded-xl border border-input bg-card px-4 text-[15px] shadow-xs outline-none focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/10";

export function PantryBoard({ items, today }: { items: PantryItem[]; today: string }) {
  // Null when closed, "new" for adding by hand, or the item being edited.
  const [editing, setEditing] = useState<PantryItem | "new" | null>(null);

  const stocked = items.filter((item) => item.state !== "out");
  const out = items.filter((item) => item.state === "out");
  const low = stocked.filter((item) => item.state === "low").length;
  const soon = stocked.filter((item) => dateNote(item, today) !== null).length;

  return (
    <>
      <StockKitchen onAddByHand={() => setEditing("new")} />

      <section aria-labelledby="shelves-heading" className="mt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
          <h2 id="shelves-heading" className="font-display text-2xl font-medium sm:text-3xl">
            On hand
          </h2>
          {stocked.length > 0 && (
            <ul aria-label="Pantry summary" className="flex flex-wrap gap-2 text-sm">
              <li>
                <Badge className="px-3 py-1 text-sm">
                  {stocked.length} {stocked.length === 1 ? "item" : "items"}
                </Badge>
              </li>
              {low > 0 && (
                <li>
                  <Badge tone="saffron" className="px-3 py-1 text-sm">
                    {low} running low
                  </Badge>
                </li>
              )}
              {soon > 0 && (
                <li>
                  <Badge tone="tomato" className="px-3 py-1 text-sm">
                    {soon} to use soon
                  </Badge>
                </li>
              )}
            </ul>
          )}
        </div>

        {stocked.length === 0 ? (
          <Card className="mt-5 flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
            <span
              aria-hidden
              className="grid size-14 shrink-0 place-items-center rounded-3xl bg-sky-soft text-sky-ink"
            >
              <Refrigerator className="size-6" />
            </span>
            <div>
              <p className="font-display text-xl font-medium">Your shelves are empty.</p>
              <p className="mt-1 max-w-lg text-muted-foreground">
                A photo of your fridge is the quickest start. Groceries you buy through Plantry land
                here once you say they&apos;re home.
              </p>
            </div>
          </Card>
        ) : (
          <div className="mt-5 grid items-start gap-6 lg:grid-cols-2">
            {AISLES.map((aisle) => {
              const shelf = stocked.filter((item) => item.aisle === aisle);
              if (shelf.length === 0) return null;
              return (
                <section key={aisle} aria-labelledby={`shelf-${aisle}`}>
                  <div className="mb-3 flex items-center gap-3">
                    <AisleTile aisle={aisle} />
                    <h3 id={`shelf-${aisle}`} className="font-display text-lg font-medium">
                      {AISLE_LABELS[aisle]}
                    </h3>
                    <span className="ml-auto text-sm text-muted-foreground tabular-nums">
                      {shelf.length}
                    </span>
                  </div>
                  <Card className="overflow-hidden">
                    <ul aria-label={AISLE_LABELS[aisle]} className="divide-y">
                      {shelf.map((item) => (
                        <ItemRow
                          key={item.id}
                          item={item}
                          today={today}
                          onOpen={() => setEditing(item)}
                        />
                      ))}
                    </ul>
                  </Card>
                </section>
              );
            })}
          </div>
        )}

        {out.length > 0 && (
          <details className="group mt-8">
            <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-full px-1 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/20 [&::-webkit-details-marker]:hidden">
              <ChevronRight
                className="size-4 transition-transform group-open:rotate-90"
                aria-hidden
              />
              Out of stock ({out.length})
            </summary>
            <Card className="mt-3 overflow-hidden lg:max-w-[calc(50%-0.75rem)]">
              <ul aria-label="Out of stock" className="divide-y">
                {out.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    today={today}
                    onOpen={() => setEditing(item)}
                  />
                ))}
              </ul>
            </Card>
          </details>
        )}
      </section>

      {editing && (
        <ItemDialog
          key={editing === "new" ? "new" : editing.id}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** The quick ways in, with adding by hand kept to a small link. */
function StockKitchen({ onAddByHand }: { onAddByHand: () => void }) {
  const [state, action, pending] = useActionState<AddPantryState, FormData>(addPantryItems, {});
  // A fresh, empty capture after each save.
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.added) setRound((current) => current + 1);
  }

  return (
    <Card className="mt-8 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-medium sm:text-2xl">Add to your kitchen</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Snap it, say it, or tap it. You&apos;ll see the list before anything is saved.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-3 text-muted-foreground sm:-mr-2 sm:ml-0"
          onClick={onAddByHand}
        >
          <PenLine aria-hidden /> Add by hand
        </Button>
      </div>
      <form action={action} className="mt-5">
        <KitchenCapture
          key={round}
          footer={(count) =>
            count > 0 && (
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                {count === 1 ? "Add 1 food to pantry" : `Add ${count} foods to pantry`}
              </Button>
            )
          }
        />
        {state.error && !pending && (
          <p role="alert" className="mt-4 text-sm text-tomato-ink">
            {state.error}
          </p>
        )}
        {state.added && !pending && (
          <p role="status" className="mt-4 text-sm font-medium text-sage-ink">
            {state.added === 1 ? "Added 1 food" : `Added ${state.added} foods`} to your pantry.
          </p>
        )}
      </form>
    </Card>
  );
}

/** "Use by Dec 8" or "Past its date" when an item's date is close; null otherwise. */
function dateNote(item: PantryItem, today: string) {
  if (!item.expiresOn || item.state === "out") return null;
  if (item.expiresOn < today) return { label: "Past its date", tone: "tomato" as const };
  if (item.expiresOn > addDays(today, USE_SOON_DAYS)) return null;
  return {
    label: item.expiresOn === today ? "Use today" : `Use by ${shortDate(item.expiresOn)}`,
    tone: "saffron" as const,
  };
}

function ItemRow({ item, today, onOpen }: { item: PantryItem; today: string; onOpen: () => void }) {
  const soon = dateNote(item, today);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors outline-none hover:bg-secondary/50 focus-visible:bg-secondary/60"
      >
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block font-medium wrap-anywhere",
              item.state === "out" && "text-muted-foreground",
            )}
          >
            {sentenceCase(item.name)}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">
            {item.state === "out" ? "None left" : formatGroceryAmount(item)}
            {item.boughtOn && item.state !== "out" && ` · bought ${shortDate(item.boughtOn)}`}
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {soon && <Badge tone={soon.tone}>{soon.label}</Badge>}
          {(item.state === "low" || item.state === "unsure") && (
            <PantryStateBadge state={item.state} />
          )}
        </span>
        <span className="sr-only">Edit {item.name}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden />
      </button>
    </li>
  );
}

const shortDate = (isoDate: string) =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Adding one item by hand, or changing one: amount, status, aisle, and dates. */
function ItemDialog({ item, onClose }: { item: PantryItem | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [state, action, pending] = useActionState<PantryFormState, FormData>(
    item ? savePantryItem : createPantryItem,
    {},
  );

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (state.saved) dialog.current?.close();
  }, [state.saved]);

  const close = () => dialog.current?.close();
  const remove = async (formData: FormData) => {
    await removePantryItem(formData);
    close();
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself.
      onClick={(event) => event.target === dialog.current && close()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md animate-fade-up overflow-y-auto rounded-3xl border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-foreground/30 backdrop:backdrop-blur-[2px]"
    >
      <form action={action} className="p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={headingId} className="font-display text-2xl font-medium">
            {item ? sentenceCase(item.name) : "Add by hand"}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mt-1 -mr-2 text-muted-foreground"
            onClick={close}
            aria-label="Close"
          >
            <X />
          </Button>
        </div>

        <div className="mt-5 space-y-4">
          {item && <input type="hidden" name="id" value={item.id} />}
          <div>
            <Label htmlFor={`${headingId}-name`}>Ingredient</Label>
            <Input
              id={`${headingId}-name`}
              name="name"
              defaultValue={item?.name ?? ""}
              maxLength={60}
              required
              autoFocus={!item}
              className="mt-1.5"
            />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
            <div>
              <Label htmlFor={`${headingId}-quantity`}>Amount</Label>
              <Input
                id={`${headingId}-quantity`}
                name="quantity"
                type="number"
                inputMode="decimal"
                min="0.01"
                max="9999"
                step="any"
                // An item that ran out needs a new amount, not zero.
                defaultValue={item && item.quantity > 0 ? item.quantity : 1}
                required
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor={`${headingId}-unit`}>Unit</Label>
              <select
                id={`${headingId}-unit`}
                name="unit"
                defaultValue={item?.unit ?? "each"}
                className={cn(fieldClass, "mt-1.5")}
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor={`${headingId}-aisle`}>Shelf</Label>
            <select
              id={`${headingId}-aisle`}
              name="aisle"
              defaultValue={item?.aisle ?? "other"}
              className={cn(fieldClass, "mt-1.5")}
            >
              {AISLES.map((aisle) => (
                <option key={aisle} value={aisle}>
                  {AISLE_LABELS[aisle]}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Status</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {PANTRY_STATES.map((option) => (
                <label key={option.value} className="cursor-pointer">
                  <input
                    type="radio"
                    name="state"
                    value={option.value}
                    defaultChecked={(item?.state ?? "have") === option.value}
                    className="peer sr-only"
                  />
                  <span className="inline-flex h-9 items-center rounded-full border border-input bg-card px-3.5 text-sm transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-4 peer-focus-visible:ring-ring/20 hover:bg-secondary peer-checked:hover:bg-primary">
                    {option.label}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <details
            className="group rounded-2xl border px-4 py-3"
            open={Boolean(item?.boughtOn || item?.openedOn || item?.expiresOn)}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium outline-none [&::-webkit-details-marker]:hidden">
              Dates <span className="font-normal text-muted-foreground">optional</span>
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <DateField id={headingId} name="boughtOn" label="Bought" value={item?.boughtOn} />
              <DateField id={headingId} name="openedOn" label="Opened" value={item?.openedOn} />
              <DateField id={headingId} name="expiresOn" label="Use by" value={item?.expiresOn} />
            </div>
          </details>
        </div>

        {state.error && !pending && (
          <p
            role="alert"
            className="mt-4 rounded-2xl bg-tomato-soft px-4 py-3 text-sm text-tomato-ink"
          >
            {state.error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {item ? "Save" : "Add to pantry"}
          </Button>
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          {item && (
            <Button
              type="submit"
              formAction={remove}
              formNoValidate
              variant="ghost"
              className="ml-auto text-tomato-ink hover:bg-tomato-soft"
            >
              <Trash2 aria-hidden /> Remove
            </Button>
          )}
        </div>
      </form>
    </dialog>
  );
}

function DateField({
  id,
  name,
  label,
  value,
}: {
  id: string;
  name: "boughtOn" | "openedOn" | "expiresOn";
  label: string;
  value?: string | null;
}) {
  return (
    <div>
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      <Input
        id={`${id}-${name}`}
        name={name}
        type="date"
        defaultValue={value ?? ""}
        className="mt-1.5"
      />
    </div>
  );
}
