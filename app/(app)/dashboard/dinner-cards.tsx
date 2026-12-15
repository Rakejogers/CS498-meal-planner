import { BookOpen, Clock, ShoppingBasket } from "lucide-react";
import Link from "next/link";
import { CookedMealButton } from "@/components/cooked-meal-button";
import { MealNumber } from "@/components/meal-number";
import { MealRating } from "@/components/meal-rating";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { MealPlan } from "@/lib/data";
import type { MealRating as Rating } from "@/lib/meal-feedback";
import { SwapMealButton } from "./swap-meal-button";

const GRID = "mt-8 grid gap-5 md:grid-cols-2";

/** A saved recipe the swap dialog can put in a dinner's place. */
export type CookbookPick = { id: string; title: string; totalMinutes: number };

// Cards arrive one after another rather than all at once.
const stagger = (index: number) => ({ animationDelay: `${index * 70}ms` });

export function Dinners({
  meals,
  ratings,
  readOnly = false,
  cookbook = [],
}: {
  meals: MealPlan["meals"];
  /** Ratings by dinner title. */
  ratings: Partial<Record<string, Rating>>;
  /** A past week: dinners can be rated, but not swapped or marked made. */
  readOnly?: boolean;
  /** Saved recipes the swap dialog offers. */
  cookbook?: CookbookPick[];
}) {
  return (
    <ul aria-label="Dinners" className={GRID}>
      {meals.map((meal, index) => (
        // Keyed by id, so a new plan's cards play their entrance again.
        <li key={meal.id} className="animate-fade-up" style={stagger(index)}>
          {/* The title's link covers the card, so the whole card opens the recipe. */}
          <Card className="relative flex h-full flex-col overflow-hidden transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(28,41,32,0.05),0_16px_32px_-16px_rgba(28,41,32,0.18)] has-[a:focus-visible]:ring-4 has-[a:focus-visible]:ring-ring/20">
            <div className="flex flex-1 flex-col p-6">
              <div className="flex items-center justify-between gap-4">
                <MealNumber position={index} size="lg" />
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
                  <Clock aria-hidden className="size-4" />
                  {meal.totalMinutes} min · Serves {meal.servings}
                </p>
              </div>
              <h2 className="mt-4 font-display text-2xl font-medium wrap-anywhere">
                {/* Prefetch the whole recipe so it opens without a loading state. */}
                <Link
                  href={`/meals/${meal.id}`}
                  prefetch
                  className="outline-none after:absolute after:inset-0 after:rounded-3xl"
                >
                  {meal.title}
                </Link>
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-foreground/75">{meal.summary}</p>
              {(meal.nights > 1 || meal.recipeId) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {meal.recipeId && (
                    <Badge tone="sage">
                      <BookOpen aria-hidden />
                      From your recipes
                    </Badge>
                  )}
                  {meal.nights > 1 && (
                    <Badge tone="plum">Cook once, eat {meal.nights} dinners</Badge>
                  )}
                </div>
              )}
            </div>
            {/* Tall enough for the buttons, so a made dinner's footer lines up with the rest. */}
            <div className="flex min-h-17 flex-wrap items-center gap-x-3 gap-y-2 border-t bg-muted/70 px-6 py-4">
              <p className="flex items-center gap-2 text-sm text-foreground/80">
                <ShoppingBasket aria-hidden className="size-4" />
                {meal.ingredients.length} ingredients
              </p>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {/* A dinner already made has come out of the pantry, so it stays. */}
                {meal.cookedAt !== null ? (
                  // Once it's made, they can say whether it's worth making again.
                  <MealRating
                    id={meal.id}
                    title={meal.title}
                    rating={ratings[meal.title] ?? null}
                  />
                ) : (
                  !readOnly && (
                    <SwapMealButton mealId={meal.id} mealTitle={meal.title} cookbook={cookbook} />
                  )
                )}
                {(!readOnly || meal.cookedAt !== null) && (
                  <CookedMealButton id={meal.id} cooked={meal.cookedAt !== null} />
                )}
              </div>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** Stand-ins shaped like dinner cards, for while a plan loads or is being made. */
export function DinnerSkeletons({ count }: { count: number }) {
  return (
    <div aria-hidden className={GRID}>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} className="animate-fade-up overflow-hidden" style={stagger(index)}>
          <div className="p-6">
            <div className="flex items-center justify-between">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-4 w-28 rounded-md" />
            </div>
            <Skeleton className="mt-4 h-7 w-3/5 rounded-lg" />
            <Skeleton className="mt-3 h-3.5 w-full rounded-md" />
            <Skeleton className="mt-2 h-3.5 w-4/5 rounded-md" />
          </div>
          <div className="flex items-center justify-between border-t bg-muted/70 px-6 py-4">
            <Skeleton className="h-4 w-24 rounded-md" />
            <div className="flex gap-2">
              <Skeleton className="h-9 w-20 rounded-full" />
              <Skeleton className="h-9 w-28 rounded-full" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
