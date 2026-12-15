"use server";

import { revalidatePath } from "next/cache";
import { cookPlannedMeal, rateMeal, saveMealToCookbook } from "@/lib/data";
import { ratingChoiceSchema } from "@/lib/meal-feedback";

export type CookedFormState = { error?: string };

const SAVE_FAILED = "We couldn't save that. Please try again.";

export async function markMealCooked(
  _prev: CookedFormState,
  formData: FormData,
): Promise<CookedFormState> {
  const id = String(formData.get("id") ?? "");
  const { ok } = await cookPlannedMeal(id);
  if (!ok) return { error: SAVE_FAILED };

  revalidatePath("/dashboard");
  revalidatePath("/pantry");
  revalidatePath(`/meals/${id}`);
  return {};
}

export type RatingFormState = { error?: string };

/**
 * Saves whether the signed-in user would make one of their dinners again, or
 * clears it. A dinner they'd make again goes in their cookbook, so later
 * weeks bring back this exact recipe.
 */
export async function saveMealRating(
  _prev: RatingFormState,
  formData: FormData,
): Promise<RatingFormState> {
  const id = String(formData.get("id") ?? "");
  const choice = ratingChoiceSchema.safeParse(formData.get("rating"));
  if (!choice.success) return { error: SAVE_FAILED };

  const { ok } = await rateMeal(id, choice.data === "none" ? null : choice.data);
  if (!ok) return { error: SAVE_FAILED };
  // The rating is saved either way; the recipe can still be saved by hand.
  if (choice.data === "loved") await saveMealToCookbook(id);

  revalidatePath("/dashboard");
  revalidatePath("/recipes");
  revalidatePath(`/meals/${id}`);
  return {};
}

export type SaveRecipeState = { error?: string };

/** Keeps one of the signed-in user's dinners in their cookbook. */
export async function saveMealRecipe(
  _prev: SaveRecipeState,
  formData: FormData,
): Promise<SaveRecipeState> {
  const id = String(formData.get("id") ?? "");
  const { ok } = await saveMealToCookbook(id);
  if (!ok) return { error: "We couldn't save that recipe. Please try again." };

  revalidatePath("/dashboard");
  revalidatePath("/recipes");
  revalidatePath(`/meals/${id}`);
  return {};
}
