"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { swapMeal, type PlanFormState } from "./actions";

/** Put it in a wrapping flex row: an error takes a line of its own below the buttons. */
export function SwapMealButton({ mealId, mealTitle }: { mealId: string; mealTitle: string }) {
  const [state, formAction, pending] = useActionState<PlanFormState, FormData>(swapMeal, {});

  return (
    <>
      <form action={formAction} className="relative z-10">
        <input type="hidden" name="mealId" value={mealId} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={pending}
          aria-label={`Swap ${mealTitle}`}
        >
          {pending ? <Loader2 className="animate-spin" /> : <RefreshCw aria-hidden="true" />}
          {pending ? "Swapping…" : "Swap"}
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
