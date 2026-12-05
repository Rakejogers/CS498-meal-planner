"use client";

import { Check, Loader2, PackageCheck } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { skipGroceries, stockGroceries, type ArrivalState } from "@/app/(app)/pantry/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { GroceryTrip } from "@/lib/data";
import { formatGroceryAmount } from "@/lib/groceries";
import { addDays, localDate } from "@/lib/meal-plan";
import { cn, sentenceCase } from "@/lib/utils";

/**
 * Asks whether a grocery trip made it home. Everything starts checked; the
 * user unchecks what didn't come, and the rest goes into the pantry.
 */
export function GroceryArrival({
  trip,
  today,
  className,
}: {
  trip: Pick<GroceryTrip, "id" | "source" | "items" | "createdAt">;
  /** The user's date (YYYY-MM-DD), from the server, so both renders agree. */
  today: string;
  className?: string;
}) {
  const [arrived, setArrived] = useState(() => new Set(trip.items.map((item) => item.name)));
  const [state, formAction, pending] = useActionState<ArrivalState, FormData>(stockGroceries, {});
  const headingId = useId();
  const kroger = trip.source === "kroger";

  const toggle = (name: string) => {
    setArrived((current) => {
      const next = new Set(current);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  };

  return (
    <Card
      aria-labelledby={headingId}
      role="region"
      className={cn("overflow-hidden border-sage/30", className)}
    >
      <div className="flex flex-wrap items-start gap-4 bg-sage-soft/60 p-5 sm:p-6">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-2xl bg-card text-sage-ink"
        >
          <PackageCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="font-display text-xl font-medium sm:text-2xl">
            {kroger ? "Did your Kroger order arrive?" : "Put your groceries away"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {kroger ? "Ordered" : "Shopped"} {formatDay(trip.createdAt, today)}. Uncheck anything
            that didn&apos;t come home, and the rest goes into your pantry.
          </p>
        </div>
      </div>

      <ul aria-label="Groceries" className="grid gap-x-6 px-5 py-3 sm:grid-cols-2 sm:px-6">
        {trip.items.map((item) => {
          const checked = arrived.has(item.name);
          return (
            <li key={item.name}>
              <label className="flex cursor-pointer items-center gap-3 py-2.5">
                <span className="relative grid size-5 shrink-0 place-items-center">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(item.name)}
                    className="peer size-5 cursor-pointer appearance-none rounded-md border-2 border-input bg-card transition-colors outline-none checked:border-primary checked:bg-primary focus-visible:ring-4 focus-visible:ring-ring/20"
                  />
                  {checked && (
                    <Check
                      aria-hidden
                      strokeWidth={3}
                      className="pointer-events-none absolute size-3.5 text-primary-foreground"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm font-medium wrap-anywhere",
                      !checked && "text-muted-foreground line-through",
                    )}
                  >
                    {sentenceCase(item.name)}
                  </span>
                  {item.product && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.product}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {formatGroceryAmount(item)}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-2 border-t px-5 py-4 sm:px-6">
        <form action={formAction}>
          <input type="hidden" name="tripId" value={trip.id} />
          <input type="hidden" name="names" value={JSON.stringify([...arrived])} />
          <Button type="submit" disabled={pending || arrived.size === 0}>
            {pending ? <Loader2 className="animate-spin" /> : <PackageCheck />}
            {arrived.size === trip.items.length
              ? "Everything's here"
              : `Add ${arrived.size} to pantry`}
          </Button>
        </form>
        <form action={skipGroceries}>
          <input type="hidden" name="tripId" value={trip.id} />
          <Button
            type="submit"
            variant="ghost"
            className="text-muted-foreground"
            disabled={pending}
          >
            {kroger ? "I didn't get this order" : "I didn't buy these"}
          </Button>
        </form>
        {state.error && !pending && (
          <p role="alert" className="w-full text-sm text-tomato-ink">
            {state.error}
          </p>
        )}
      </div>
    </Card>
  );
}

/** "today", "yesterday", or "on Tue, Dec 1", on the planner's calendar. */
function formatDay(iso: string, today: string) {
  const day = localDate(new Date(iso));
  if (day >= today) return "today";
  if (day === addDays(today, -1)) return "yesterday";
  return `on ${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })}`;
}
