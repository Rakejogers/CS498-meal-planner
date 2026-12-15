"use client";

import { Loader2, PackageCheck, RotateCcw } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { recordStoreTrip, type StoreTripState } from "./actions";

/**
 * For shopping in person: how much of the list is in the basket, and one tap
 * after the trip to put it all in the pantry. Once a trip is put away, it says so.
 */
export function StoreTrip({
  planId,
  names,
  done,
  stockedOn,
  canRecord,
  onStartOver,
}: {
  planId: string;
  /** What's on the list now, including items put back from the pantry. */
  names: string[];
  /** How many of `names` are checked off. */
  done: number;
  stockedOn: string | null;
  /** False while an earlier trip waits to be put away. */
  canRecord: boolean;
  onStartOver: () => void;
}) {
  const [state, formAction, pending] = useActionState<StoreTripState, FormData>(
    recordStoreTrip,
    {},
  );
  const total = names.length;

  return (
    <div>
      <h2 className="hidden font-display text-lg font-medium lg:block">In your basket</h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:mt-3 lg:block">
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl font-medium tabular-nums lg:text-4xl">
            {done}
            <span className="text-lg text-muted-foreground lg:text-2xl"> / {total}</span>
            <span className="ml-2 font-sans text-xs font-normal text-muted-foreground lg:hidden">
              in your basket
            </span>
          </p>
          <div
            role="progressbar"
            aria-label="Items in your basket"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary lg:mt-4 lg:h-2"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ width: `${total ? (done / total) * 100 : 0}%` }}
            />
          </div>
          {total > 0 && done === total && (
            <p className="mt-3 hidden animate-fade-up text-sm font-medium text-sage-ink lg:block">
              Everything&apos;s in the basket. Enjoy the week!
            </p>
          )}
        </div>

        {canRecord && (
          <form action={formAction} className="shrink-0 lg:mt-5">
            <input type="hidden" name="planId" value={planId} />
            <input type="hidden" name="names" value={JSON.stringify(names)} />
            <Button
              type="submit"
              size="sm"
              variant={stockedOn ? "outline" : "default"}
              disabled={pending}
              className="lg:h-11 lg:w-full"
            >
              {pending ? <Loader2 className="animate-spin" /> : <PackageCheck aria-hidden />}I
              bought these
            </Button>
          </form>
        )}
        {state.error && !pending && (
          <p role="alert" className="basis-full text-sm text-tomato-ink lg:mt-3">
            {state.error}
          </p>
        )}
      </div>

      <p className="mt-4 hidden text-xs leading-relaxed text-muted-foreground lg:block">
        {stockedOn
          ? `You put this week's groceries away ${stockedOn}. Shopped again? Add the list once more.`
          : "Check things off as you shop. Back home, tap “I bought these” and they go into your pantry."}
      </p>
      {done > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 -ml-3 hidden text-muted-foreground lg:inline-flex"
          onClick={onStartOver}
        >
          <RotateCcw aria-hidden="true" /> Start over
        </Button>
      )}
    </div>
  );
}
