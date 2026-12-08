"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { planWeek } from "@/lib/ai/plan-week";
import {
  getFoodPreferences,
  getMealFeedback,
  getPantryItems,
  getPlannedMeal,
  getProfile,
  getRecentMeals,
  getWeekPlan,
  recordMealSwap,
  replacePlannedMeal,
  saveMealPlan,
} from "@/lib/data";
import { swapReasonSchema } from "@/lib/meal-feedback";
import { cookingNights, mealsForWeek, scaleMealQuantities } from "@/lib/meal-prep";
import { isPlannableWeek, localDate } from "@/lib/meal-plan";
import { PROTEINS, usedUpProteins, type Protein } from "@/lib/meal-variety";
import { pantryForPlanning, remainingPantry } from "@/lib/pantry";

export type PlanFormState = {
  error?: string;
};

const PLAN_FAILED = "We couldn't plan your dinners. Please try again.";

const swapFormSchema = z.object({ mealId: z.guid(), reason: swapReasonSchema });

/**
 * Plans the dinners for the week the form names (this week or next) for the
 * signed-in user. Everything else the plan is based on comes from their saved
 * settings and feedback.
 */
export async function planWeekAction(
  _previousState: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  return generatePlan(String(formData.get("weekStart") ?? ""));
}

/**
 * Plans the signed-in user's dinners for the week starting `weekStart`,
 * replacing any plan that week already has. Only this week and next can be
 * planned; past weeks stay as they were.
 */
export async function generatePlan(weekStart: string): Promise<PlanFormState> {
  const today = localDate(new Date());
  if (!isPlannableWeek(weekStart, today)) return { error: PLAN_FAILED };

  const [{ householdSize, mealsPerWeek, cookingDays }, preferences, pantryItems, recent, feedback] =
    await Promise.all([
      getProfile(),
      getFoodPreferences(),
      getPantryItems(),
      getRecentMeals(today),
      getMealFeedback(),
    ]);
  const pantry = pantryForPlanning(pantryItems);

  const nights = cookingNights(mealsPerWeek, cookingDays);
  const plan = await planWeek({
    dinners: nights.length,
    nights,
    householdSize,
    preferences,
    pantry,
    // Asking again, or planning a new week, should bring different dinners:
    // recent titles and cuisines include this week's and next week's plans.
    avoid: recent.titles,
    recentCuisines: recent.cuisines,
    feedback,
  });
  if (!plan.ok) return { error: PLAN_FAILED };

  // New dinners replace any the week already had.
  const { ok } = await saveMealPlan(weekStart, mealsForWeek(plan.meals, nights));
  if (!ok) return { error: PLAN_FAILED };

  revalidatePath("/dashboard");
  return {};
}

const isProtein = (protein: Protein | null): protein is Protein =>
  protein !== null && protein !== "other";

/**
 * Generates one replacement for a dinner in the signed-in user's plan for this
 * week or next that they haven't made yet, shaped by why they swapped it. Only that dinner
 * changes, so the others keep their ids and whether they were made.
 */
export async function swapMeal(
  _previousState: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const input = swapFormSchema.safeParse({
    mealId: formData.get("mealId"),
    reason: formData.get("reason"),
  });
  if (!input.success) return { error: PLAN_FAILED };
  const { mealId, reason } = input.data;

  const today = localDate(new Date());
  // Past weeks are kept as they were.
  const meal = await getPlannedMeal(mealId);
  if (!meal || !isPlannableWeek(meal.weekStart, today)) return { error: PLAN_FAILED };
  const [{ householdSize }, preferences, plan, pantryItems, recent, feedback] = await Promise.all([
    getProfile(),
    getFoodPreferences(),
    getWeekPlan(meal.weekStart),
    getPantryItems(),
    getRecentMeals(today),
    getMealFeedback(),
  ]);
  const swapped = plan?.meals.find((meal) => meal.id === mealId);
  if (!plan || !swapped || swapped.cookedAt) return { error: PLAN_FAILED };
  const others = plan.meals.filter((meal) => meal !== swapped);
  const otherProteins = others.map((meal) => meal.mainProtein).filter(isProtein);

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
    avoid: [...new Set([...plan.meals.map((meal) => meal.title), ...recent.titles])],
    recentCuisines: [
      ...new Set([
        ...others.flatMap((meal) => (meal.cuisine ? [meal.cuisine] : [])),
        ...recent.cuisines,
      ]),
    ],
    // Too similar: stay off every protein the week already has. Otherwise only
    // the ones already carrying two dinners.
    avoidProteins:
      reason === "too-similar"
        ? PROTEINS.filter((protein) => otherProteins.includes(protein))
        : usedUpProteins(otherProteins.map((mainProtein) => ({ mainProtein }))),
    shopping: others.flatMap((meal) => meal.ingredients.map((ingredient) => ingredient.name)),
    feedback,
    swap: {
      title: swapped.title,
      reason,
      totalMinutes: swapped.totalMinutes,
      ingredients: swapped.ingredients.map((ingredient) => ingredient.name),
    },
  });
  if (!replacement.ok) return { error: PLAN_FAILED };

  const { ok } = await replacePlannedMeal(
    swapped.id,
    scaleMealQuantities(replacement.meals[0], swapped.nights),
  );
  if (!ok) return { error: PLAN_FAILED };
  // The new dinner is in either way; a missed log only means less to learn from.
  await recordMealSwap(swapped.title, reason);

  revalidatePath("/dashboard");
  revalidatePath("/groceries");
  revalidatePath(`/meals/${swapped.id}`);
  return {};
}
