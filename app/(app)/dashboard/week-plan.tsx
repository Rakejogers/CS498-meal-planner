"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { MealPlan } from "@/lib/data";
import type { MealRating } from "@/lib/meal-feedback";
import { planWeekAction, type PlanFormState } from "./actions";
import { Dinners, DinnerSkeletons, type CookbookPick } from "./dinner-cards";

/**
 * One week's dinners. This week and next can be planned, replanned, and
 * swapped; while a plan is being made, placeholder cards stand in for the
 * dinners on their way. Past weeks are there to look back on.
 */
export function WeekPlan({
  nav,
  weekStart,
  offset,
  plan,
  ratings,
  mealsPerWeek,
  cookingDays,
  cookbook,
  waiting,
}: {
  /** The week picker, which leads the row above the dinners. */
  nav: ReactNode;
  weekStart: string;
  /** Weeks from this one: 0 is this week, 1 next week, negative is past. */
  offset: number;
  plan: MealPlan | null;
  /** Ratings of the plan's dinners, by title. */
  ratings: Partial<Record<string, MealRating>>;
  mealsPerWeek: number;
  cookingDays: number;
  /** Saved recipes the swap dialog offers. */
  cookbook: CookbookPick[];
  /** Titles of saved recipes asked for in this week, which planning it includes. */
  waiting: string[];
}) {
  const [state, formAction, pending] = useActionState<PlanFormState, FormData>(planWeekAction, {});
  const past = offset < 0;
  const cooks = plan?.meals ?? [];
  const prepping = cookingDays < mealsPerWeek;

  if (past) {
    const made = cooks.filter((meal) => meal.cookedAt !== null).length;
    return (
      <>
        <div className={HEADER_ROW}>
          {nav}
          {plan && (
            <p className="text-muted-foreground">
              {made > 0
                ? `You made ${made} of ${cooks.length} ${cooks.length === 1 ? "meal" : "meals"}.`
                : "Here's what was on the menu."}
            </p>
          )}
        </div>
        {plan ? (
          <Dinners meals={plan.meals} ratings={ratings} readOnly />
        ) : (
          <p className="mt-6 text-lg text-muted-foreground">Nothing was planned this week.</p>
        )}
      </>
    );
  }

  const planButton = (
    <form action={formAction}>
      <input type="hidden" name="weekStart" value={weekStart} />
      <Button
        type="submit"
        size={plan ? "default" : "lg"}
        variant={plan ? "outline" : "default"}
        disabled={pending}
      >
        {pending ? (
          <>
            <Loader2 className="animate-spin" />
            Picking dinners…
          </>
        ) : plan ? (
          "Plan more dinners"
        ) : offset === 0 ? (
          "Plan my week"
        ) : (
          "Plan next week"
        )}
      </Button>
    </form>
  );

  return (
    <div aria-busy={pending}>
      <div className={HEADER_ROW}>
        {nav}
        {plan && (
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/groceries?week=${weekStart}`} className={buttonVariants()}>
              Grocery list <ArrowRight aria-hidden="true" />
            </Link>
            {planButton}
          </div>
        )}
      </div>
      {!plan && (
        <>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            {offset > 0 && "Get a head start on next week. "}
            {prepping
              ? `We'll plan ${cookingDays} ${cookingDays === 1 ? "meal" : "meals"}, with enough food for ${mealsPerWeek} dinners.`
              : `We'll pick ${mealsPerWeek} ${mealsPerWeek === 1 ? "dinner" : "dinners"} around what you like and how many you're cooking for.`}
          </p>
          {waiting.length > 0 && (
            <p className="mt-3 max-w-2xl text-muted-foreground">
              From your recipes, you asked for{" "}
              {waiting.map((title, index) => (
                <span key={title}>
                  {index > 0 && (index === waiting.length - 1 ? " and " : ", ")}
                  <span className="font-medium text-foreground">{title}</span>
                </span>
              ))}
              . {waiting.length === 1 ? "It'll be" : "They'll be"} part of this plan.
            </p>
          )}
          <div className="mt-6">{planButton}</div>
        </>
      )}

      {state.error && !pending && (
        <p
          role="alert"
          className="mt-6 animate-fade-up rounded-2xl bg-tomato-soft px-4 py-3 text-sm text-tomato-ink"
        >
          {state.error}
        </p>
      )}

      {pending ? (
        <>
          <PlanningMessage />
          <DinnerSkeletons count={cookingDays} />
        </>
      ) : (
        plan && <Dinners meals={plan.meals} ratings={ratings} cookbook={cookbook} />
      )}
    </div>
  );
}

// The week picker on the left, the week's actions on the right.
const HEADER_ROW = "mt-6 flex flex-wrap items-center justify-between gap-4";

const PLANNING_MESSAGES = [
  "Picking dinners you'll like…",
  "Steering clear of what you can't eat…",
  "Balancing the week…",
  "Writing up the recipes…",
];

/** A line that changes every few seconds while a plan is being made. */
function PlanningMessage() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(
      () => setIndex((current) => Math.min(current + 1, PLANNING_MESSAGES.length - 1)),
      2800,
    );
    return () => clearInterval(timer);
  }, []);

  return (
    <p role="status" className="mt-8 flex items-center gap-2.5 text-sm text-muted-foreground">
      <span className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-sage opacity-60" />
        <span className="relative inline-flex size-2.5 rounded-full bg-sage" />
      </span>
      <span key={index} className="animate-fade-up">
        {PLANNING_MESSAGES[index]}
      </span>
    </p>
  );
}
