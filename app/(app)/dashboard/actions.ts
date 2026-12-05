"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { planWeek } from "@/lib/ai/plan-week";
import {
  getFoodPreferences,
  getMealPlan,
  getPantryItems,
  getProfile,
  replacePlannedMeal,
  saveMealPlan,
} from "@/lib/data";
import { mealDbCandidatesFromPantry } from "@/lib/mealdb";
import { cookingNights, mealsForWeek, scaleMealQuantities } from "@/lib/meal-prep";
import { localDate, upcomingWeekStart } from "@/lib/meal-plan";
import { pantryForPlanning, remainingPantry } from "@/lib/pantry";

export type PlanFormState = {
  error?: string;
};

const PLAN_FAILED = "We couldn't plan your dinners. Please try again.";

const swapFormSchema = z.object({ mealId: z.guid() });

// Everything the plan is based on comes from the signed-in user's saved
// settings, so the form sends nothing.
export async function generatePlan(): Promise<PlanFormState> {
  const today = localDate(new Date());
  const [{ householdSize, mealsPerWeek, cookingDays }, preferences, shownPlan, pantryItems] =
    await Promise.all([getProfile(), getFoodPreferences(), getMealPlan(today), getPantryItems()]);
  const pantry = pantryForPlanning(pantryItems);
  const mealDbCandidates = pantry.length
    ? await mealDbCandidatesFromPantry(pantry.map((item) => item.name))
    : [];

  const nights = cookingNights(mealsPerWeek, cookingDays);
  const plan = await planWeek({
    dinners: nights.length,
    nights,
    householdSize,
    preferences,
    pantry,
    mealDbCandidates: mealDbCandidates.map((candidate) => candidate.title),
    // Asking again should bring different dinners, not the same ones.
    avoid: shownPlan?.meals.map((meal) => meal.title),
  });
  if (!plan.ok) return { error: PLAN_FAILED };

  // New dinners replace the plan on screen; a first plan is for next week.
  const weekStart = shownPlan?.weekStart ?? upcomingWeekStart(today);
  const { ok } = await saveMealPlan(weekStart, mealsForWeek(plan.meals, nights));
  if (!ok) return { error: PLAN_FAILED };

  revalidatePath("/dashboard");
  return {};
}

/**
 * Generates one replacement for a dinner in the signed-in user's current plan
 * that they haven't made yet. Only that dinner changes, so the others keep their
 * ids and whether they were made.
 */
export async function swapMeal(
  _previousState: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const input = swapFormSchema.safeParse({ mealId: formData.get("mealId") });
  if (!input.success) return { error: PLAN_FAILED };

  const today = localDate(new Date());
  const [{ householdSize }, preferences, plan, pantryItems] = await Promise.all([
    getProfile(),
    getFoodPreferences(),
    getMealPlan(today),
    getPantryItems(),
  ]);
  const swapped = plan?.meals.find((meal) => meal.id === input.data.mealId);
  if (!plan || !swapped || swapped.cookedAt) return { error: PLAN_FAILED };
  const others = plan.meals.filter((meal) => meal !== swapped);

  const replacement = await planWeek({
    dinners: 1,
    nights: [swapped.nights],
    householdSize,
    preferences,
    // Made dinners already came out of the pantry; the others still will.
    pantry: remainingPantry(
      pantryForPlanning(pantryItems),
      others.filter((meal) => !meal.cookedAt),
    ).filter((item) => item.quantity > 0),
    avoid: plan.meals.map((meal) => meal.title),
    shopping: others.flatMap((meal) => meal.ingredients.map((ingredient) => ingredient.name)),
  });
  if (!replacement.ok) return { error: PLAN_FAILED };

  const { ok } = await replacePlannedMeal(
    swapped.id,
    scaleMealQuantities(replacement.meals[0], swapped.nights),
  );
  if (!ok) return { error: PLAN_FAILED };

  revalidatePath("/dashboard");
  revalidatePath("/groceries");
  revalidatePath(`/meals/${swapped.id}`);
  return {};
}
