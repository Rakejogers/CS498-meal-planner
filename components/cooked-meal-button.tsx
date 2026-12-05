"use client";

import { Check, Loader2 } from "lucide-react";
import { useActionState } from "react";
import { markMealCooked, type CookedFormState } from "@/app/(app)/meals/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/**
 * Records that this dinner was cooked and removes its amounts from the pantry
 * once. Put it in a wrapping flex row: an error takes a line of its own.
 */
export function CookedMealButton({ id, cooked }: { id: string; cooked: boolean }) {
  const [state, formAction, pending] = useActionState<CookedFormState, FormData>(
    markMealCooked,
    {},
  );

  if (cooked) {
    return (
      <Badge tone="sage">
        <Check aria-hidden /> Made
      </Badge>
    );
  }

  return (
    <>
      <form action={formAction} className="relative z-10">
        <input type="hidden" name="id" value={id} />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Check aria-hidden />}I made this
        </Button>
      </form>
      {state.error && !pending && (
        <p role="alert" className="order-last basis-full text-right text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </>
  );
}
