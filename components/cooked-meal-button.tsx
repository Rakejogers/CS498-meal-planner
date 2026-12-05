"use client";

import { Check, Loader2 } from "lucide-react";
import { useActionState } from "react";
import { markMealCooked, type CookedFormState } from "@/app/(app)/meals/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** Records that this dinner was cooked and removes its amounts from the pantry once. */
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
    <form action={formAction} className="relative z-10 flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}I made this
      </Button>
      {state.error && !pending && (
        <p role="alert" className="text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </form>
  );
}
