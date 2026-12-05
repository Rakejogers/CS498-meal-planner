"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useActionState, useOptimistic } from "react";
import { saveMealRating, type RatingFormState } from "@/app/(app)/meals/actions";
import type { MealRating as Rating } from "@/lib/meal-feedback";
import { cn } from "@/lib/utils";

const CHOICES = [
  { value: "loved", label: "Make it again", icon: ThumbsUp, on: "bg-sage-soft text-sage-ink" },
  {
    value: "disliked",
    label: "Not for us",
    icon: ThumbsDown,
    on: "bg-tomato-soft text-tomato-ink",
  },
] as const;

/**
 * Asks whether they'd make a dinner again. Loved dinners come back in later
 * plans, and ones they didn't enjoy steer plans away. Pressing the chosen
 * answer again clears it. Put it in a wrapping flex row: an error takes a line
 * of its own.
 */
export function MealRating({
  id,
  title,
  rating,
}: {
  id: string;
  title: string;
  rating: Rating | null;
}) {
  const [shown, setShown] = useOptimistic(rating);
  const [state, formAction] = useActionState<RatingFormState, FormData>(
    async (previous, formData) => {
      const choice = formData.get("rating");
      setShown(choice === "loved" || choice === "disliked" ? choice : null);
      return saveMealRating(previous, formData);
    },
    {},
  );

  return (
    <>
      <form
        action={formAction}
        role="group"
        aria-label={`Would you make ${title} again?`}
        className="relative z-10 flex items-center gap-1"
      >
        <input type="hidden" name="id" value={id} />
        {CHOICES.map(({ value, label, icon: Icon, on }) => {
          const pressed = shown === value;
          return (
            <button
              key={value}
              type="submit"
              name="rating"
              value={pressed ? "none" : value}
              aria-pressed={pressed}
              aria-label={label}
              title={label}
              className={cn(
                "grid size-8 cursor-pointer place-items-center rounded-full transition-all outline-none focus-visible:ring-4 focus-visible:ring-ring/20 active:scale-90",
                pressed ? on : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              <Icon
                key={String(pressed)}
                aria-hidden
                className={cn("size-4", pressed && "animate-pop-in")}
                strokeWidth={pressed ? 2.5 : 2}
              />
            </button>
          );
        })}
      </form>
      {state.error && (
        <p role="alert" className="order-last basis-full text-right text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </>
  );
}
