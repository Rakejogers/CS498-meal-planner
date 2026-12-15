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
  getRecipe,
  getRecipes,
  getWeekPlan,
  recordMealSwap,
  replacePlannedMeal,
  saveMealPlan,
  updateRecipe,
} from "@/lib/data";
import { pickSavedRecipes, recipeAsDinner, unsafeRecipes } from "@/lib/cookbook";
import { swapReasonSchema } from "@/lib/meal-feedback";
import { cookingNights, mealsForWeek, scaleMealQuantities } from "@/lib/meal-prep";
import { currentWeekStart, isPlannableWeek, localDate } from "@/lib/meal-plan";
import { PROTEINS, usedUpProteins, type Protein } from "@/lib/meal-variety";
import { availablePantryNames, pantryForPlanning, remainingPantry } from "@/lib/pantry";

export type PlanFormState = {
  error?: string;
};

const PLAN_FAILED = "We couldn't plan your dinners. Please try again.";

const swapFormSchema = z.object({ mealId: z.guid(), reason: swapReasonSchema });
const swapInFormSchema = z.object({ mealId: z.guid(), recipeId: z.guid() });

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

  const [
    { householdSize, mealsPerWeek, cookingDays, cookbookMix },
    preferences,
    pantryItems,
    recent,
    feedback,
    recipes,
  ] = await Promise.all([
    getProfile(),
    getFoodPreferences(),
    getPantryItems(),
    getRecentMeals(today),
    getMealFeedback(),
    getRecipes(),
  ]);
  const pantry = pantryForPlanning(pantryItems);

  const nights = cookingNights(mealsPerWeek, cookingDays);
  // Recipes they asked for in this week, then ones the cookbook brings back.
  const saved = pickSavedRecipes(recipes, {
    weekStart,
    thisWeek: currentWeekStart(today),
    slots: nights.length,
    mix: cookbookMix,
    recentTitles: recent.titles,
    disliked: feedback.disliked,
    preferences,
    pantry: new Set(availablePantryNames(pantryItems)),
  });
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
    saved: saved.map((recipe) => recipeAsDinner(recipe, householdSize)),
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
  await Promise.all([
    recordMealSwap(swapped.title, reason),
    releaseRecipe(swapped.recipeId, meal.weekStart),
  ]);

  revalidateSwap(swapped.id);
  return {};
}

/**
 * A saved recipe swapped out of a week it was asked for stops being asked
 * for, so planning that week again doesn't bring it straight back.
 */
async function releaseRecipe(recipeId: string | null, weekStart: string) {
  if (!recipeId) return;
  const recipe = await getRecipe(recipeId);
  if (recipe?.queuedFor === weekStart) await updateRecipe(recipe.id, { queuedFor: null });
}

function revalidateSwap(mealId: string) {
  revalidatePath("/dashboard");
  revalidatePath("/groceries");
  revalidatePath("/recipes");
  revalidatePath(`/meals/${mealId}`);
}

const SWAP_IN_FAILED = "We couldn't swap in that recipe. Please try again.";

/**
 * Puts one of the signed-in user's saved recipes in place of a dinner they
 * haven't made yet in this week's or next week's plan, scaled for their
 * household and the nights that dinner covers.
 */
export async function swapInRecipe(
  _previousState: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const input = swapInFormSchema.safeParse({
    mealId: formData.get("mealId"),
    recipeId: formData.get("recipeId"),
  });
  if (!input.success) return { error: SWAP_IN_FAILED };

  const today = localDate(new Date());
  const [meal, recipe, { householdSize }, preferences] = await Promise.all([
    getPlannedMeal(input.data.mealId),
    getRecipe(input.data.recipeId),
    getProfile(),
    getFoodPreferences(),
  ]);
  if (!meal || !recipe || meal.cookedAt || !isPlannableWeek(meal.weekStart, today)) {
    return { error: SWAP_IN_FAILED };
  }
  const blocked = unsafeRecipes([recipe], preferences).get(recipe);
  if (blocked) return { error: `${recipe.title} uses ${blocked}, which you can't eat.` };

  const { ok } = await replacePlannedMeal(
    meal.id,
    scaleMealQuantities(recipeAsDinner(recipe, householdSize), meal.nights),
  );
  if (!ok) return { error: SWAP_IN_FAILED };
  if (meal.recipeId !== recipe.id) await releaseRecipe(meal.recipeId, meal.weekStart);

  revalidateSwap(meal.id);
  revalidatePath(`/recipes/${recipe.id}`);
  return {};
}
