import type { Metadata } from "next";
import { getMealPlan, getMealRatings, getProfile } from "@/lib/data";
import { localDate } from "@/lib/meal-plan";
import { WeekPlan } from "./week-plan";

export const metadata: Metadata = {
  title: "Your week",
};

export default async function DashboardPage() {
  const [{ displayName, mealsPerWeek, cookingDays }, plan] = await Promise.all([
    getProfile(),
    getMealPlan(localDate(new Date())),
  ]);
  const ratings = await getMealRatings(plan?.meals.map((meal) => meal.title) ?? []);

  return (
    <div className="animate-fade-up">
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
