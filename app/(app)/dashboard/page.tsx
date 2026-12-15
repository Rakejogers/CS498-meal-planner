import { ArrowRight, PackageCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { swapSuggestions, unsafeRecipes } from "@/lib/cookbook";
import {
  getFoodPreferences,
  getMealFeedback,
  getMealPlan,
  getMealRatings,
  getPendingGroceryTrip,
  getPlannedWeeks,
  getProfile,
  getRecipes,
  getWeekPlan,
} from "@/lib/data";
import {
  currentWeekStart,
  lastPlannableWeek,
  localDate,
  parseWeekStart,
  weekNeighbors,
  weekOffset,
} from "@/lib/meal-plan";
import { WeekNav } from "./week-nav";
import { WeekPlan } from "./week-plan";

export const metadata: Metadata = {
  title: "Your week",
};

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const today = localDate(new Date());
  const thisWeek = currentWeekStart(today);
  const requested = parseWeekStart((await searchParams).week);
  // A week further ahead than can be planned falls back like no week at all:
  // the plan they're cooking from, or this week if there's none.
  const weekStart =
    requested && requested <= lastPlannableWeek(today)
      ? requested
      : ((await getMealPlan(today))?.weekStart ?? thisWeek);

  const [
    { displayName, mealsPerWeek, cookingDays },
    plan,
    plannedWeeks,
    trip,
    recipes,
    preferences,
    feedback,
  ] = await Promise.all([
    getProfile(),
    getWeekPlan(weekStart),
    getPlannedWeeks(),
    getPendingGroceryTrip(),
    getRecipes(),
    getFoodPreferences(),
    getMealFeedback(),
  ]);
  // Saved recipes to offer in a swap, and ones waiting for this week's plan.
  const suggestions = swapSuggestions(recipes, {
    weekTitles: plan?.meals.map((meal) => meal.title) ?? [],
    disliked: feedback.disliked,
    preferences,
  }).map(({ id, title, totalMinutes }) => ({ id, title, totalMinutes }));
  const unsafe = unsafeRecipes(recipes, preferences);
  const waiting = recipes
    .filter((recipe) => recipe.queuedFor === weekStart && !unsafe.has(recipe))
    .map((recipe) => recipe.title);
  const { previous, next } = weekNeighbors(weekStart, today, plannedWeeks);
  const offset = weekOffset(weekStart, today);
  const ratings = await getMealRatings(plan?.meals.map((meal) => meal.title) ?? []);

  return (
    <div className="animate-fade-up">
      {trip && (
        <Link
          href="/pantry"
          className="mb-8 flex items-center gap-4 rounded-3xl border border-sage/30 bg-sage-soft/60 p-4 transition-colors outline-none hover:bg-sage-soft focus-visible:ring-4 focus-visible:ring-ring/20 sm:px-5"
        >
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-2xl bg-card text-sage-ink"
          >
            <PackageCheck className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">
              {trip.source === "kroger" ? "Did your Kroger order arrive?" : "Groceries home?"}
            </span>
            <span className="block text-sm text-muted-foreground">
              Check off what came, and your pantry updates itself.
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-sage-ink" aria-hidden />
        </Link>
      )}
      <h1 className="font-display text-4xl font-medium sm:text-5xl">
        Hi {displayName || "there"}.
      </h1>
      <WeekPlan
        // A fresh form per week, so one week's error doesn't follow you to the next.
        key={weekStart}
        nav={
          <WeekNav
            weekStart={weekStart}
            offset={offset}
            thisWeek={thisWeek}
            previous={previous}
            next={next}
          />
        }
        weekStart={weekStart}
        offset={offset}
        plan={plan}
        ratings={Object.fromEntries(ratings)}
        mealsPerWeek={mealsPerWeek}
        cookingDays={cookingDays}
        cookbook={suggestions}
        waiting={waiting}
      />
    </div>
  );
}
