import { ArrowRight, PackageCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getMealPlan, getMealRatings, getPendingGroceryTrip, getProfile } from "@/lib/data";
import { localDate } from "@/lib/meal-plan";
import { WeekPlan } from "./week-plan";

export const metadata: Metadata = {
  title: "Your week",
};

export default async function DashboardPage() {
  const [{ displayName, mealsPerWeek, cookingDays }, plan, trip] = await Promise.all([
    getProfile(),
    getMealPlan(localDate(new Date())),
    getPendingGroceryTrip(),
  ]);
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
        plan={plan}
        ratings={Object.fromEntries(ratings)}
        mealsPerWeek={mealsPerWeek}
        cookingDays={cookingDays}
      />
    </div>
  );
}
