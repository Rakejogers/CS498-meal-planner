"use client";

import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { saveMealRecipe, type SaveRecipeState } from "@/app/(app)/meals/actions";
import { Button } from "@/components/ui/button";
import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Keeps a dinner in the cookbook, or links to it once it's there. Put it in a
 * wrapping flex row: an error takes a line of its own.
 */
export function SaveRecipeButton({
  mealId,
  recipeId,
}: {
  mealId: string;
  /** The cookbook recipe this dinner is saved as, or null. */
  recipeId: string | null;
}) {
  const [state, formAction, pending] = useActionState<SaveRecipeState, FormData>(
    saveMealRecipe,
    {},
  );

  if (recipeId) {
    return (
      <Link
        href={`/recipes/${recipeId}`}
        className={cn(
          badgeVariants({ tone: "plum" }),
          "relative z-10 outline-none hover:underline focus-visible:ring-4 focus-visible:ring-ring/20",
        )}
      >
        <BookmarkCheck aria-hidden /> In your recipes
      </Link>
    );
  }

  return (
    <>
      <form action={formAction} className="relative z-10">
        <input type="hidden" name="id" value={mealId} />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Bookmark aria-hidden />}
          Save recipe
        </Button>
      </form>
      {state.error && !pending && (
        <p role="alert" className="order-last basis-full text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </>
  );
}
