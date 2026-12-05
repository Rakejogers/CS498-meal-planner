"use client";

import { Ban, Copy, Loader2, Meh, RefreshCw, Timer, type LucideIcon } from "lucide-react";
import { useActionState, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { SWAP_REASONS, type SwapReason } from "@/lib/meal-feedback";
import { swapMeal, type PlanFormState } from "./actions";

const REASON_ICONS: Record<SwapReason, LucideIcon> = {
  "not-in-mood": Meh,
  "too-similar": Copy,
  "too-long": Timer,
  ingredient: Ban,
};

/**
 * Swaps a dinner for another one, after asking why in a dialog so the new
 * dinner fixes what was wrong and later plans learn from it. Put it in a
 * wrapping flex row: an error takes a line of its own below the buttons.
 */
export function SwapMealButton({ mealId, mealTitle }: { mealId: string; mealTitle: string }) {
  const [state, formAction, pending] = useActionState<PlanFormState, FormData>(swapMeal, {});
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        aria-label={`Swap ${mealTitle}`}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="relative z-10"
      >
        {pending ? <Loader2 className="animate-spin" /> : <RefreshCw aria-hidden="true" />}
        {pending ? "Swapping…" : "Swap"}
      </Button>

      {/* A modal dialog sits above the page, so the card's overflow can't clip it. */}
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        // The dialog's own box is only reached by clicking the backdrop around the panel.
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
        className="m-auto w-[calc(100%-2rem)] max-w-sm animate-fade-up rounded-3xl bg-popover p-0 text-popover-foreground shadow-[0_2px_4px_rgba(28,41,32,0.06),0_24px_48px_-16px_rgba(28,41,32,0.3)] backdrop:bg-foreground/30 backdrop:backdrop-blur-[2px]"
      >
        <form
          action={(formData) => {
            dialog.current?.close();
            formAction(formData);
          }}
          className="p-6"
        >
          <input type="hidden" name="mealId" value={mealId} />
          <h2 id={`${id}-title`} className="font-display text-2xl font-medium">
            Swap this dinner?
          </h2>
          <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
            What&apos;s wrong with <span className="font-medium text-foreground">{mealTitle}</span>?
            We&apos;ll pick something that fixes it.
          </p>
          <div className="mt-5 grid gap-2">
            {SWAP_REASONS.map(({ value, label }) => {
              const Icon = REASON_ICONS[value];
              return (
                <Button
                  key={value}
                  type="submit"
                  name="reason"
                  value={value}
                  variant="outline"
                  className="justify-start"
                >
                  <Icon aria-hidden className="text-muted-foreground" />
                  {label}
                </Button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            className="mt-3 w-full text-muted-foreground"
            onClick={() => dialog.current?.close()}
          >
            Keep this dinner
          </Button>
        </form>
      </dialog>

      {state.error && !pending && (
        <p role="alert" className="order-last basis-full text-right text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </>
  );
}
