"use client";

import { Loader2, PackageCheck } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { recordStoreTrip, type StoreTripState } from "./actions";

/**
 * For shopping in person: one tap after the trip, then a checklist of what to
 * put in the pantry. Once a trip is put away, it says so instead.
 */
export function StoreTrip({
  planId,
  names,
  stockedOn,
}: {
  planId: string;
  /** What's on the list now, including items put back from the pantry. */
  names: string[];
  stockedOn: string | null;
}) {
  const [state, formAction, pending] = useActionState<StoreTripState, FormData>(
    recordStoreTrip,
    {},
  );

  return (
    <Card className="p-6">
      <h2 className="font-display text-lg font-medium">Back from the store?</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {stockedOn
          ? `You put this week's groceries away ${stockedOn}. Shopped again? Add the list once more.`
          : "Tell us when you're home, and this list goes into your pantry. You can uncheck anything you skipped."}
      </p>
      <form action={formAction} className="mt-4">
        <input type="hidden" name="planId" value={planId} />
        <input type="hidden" name="names" value={JSON.stringify(names)} />
        <Button
          type="submit"
          size="sm"
          variant={stockedOn ? "outline" : "default"}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" /> : <PackageCheck aria-hidden />}I bought
          these
        </Button>
      </form>
      {state.error && !pending && (
        <p role="alert" className="mt-3 text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </Card>
  );
}
