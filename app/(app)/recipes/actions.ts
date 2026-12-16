"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  knownCuisine,
  readRecipePhotos,
  readRecipeText,
  type ImportedRecipe,
} from "@/lib/ai/read-recipe";
import {
  cookbookMixSchema,
  MAX_RECIPE_PHOTOS,
  parseRecipeDraft,
  recipeAsDinner,
  unsafeRecipes,
  type RecipeDraftInput,
} from "@/lib/cookbook";
import {
  addPlannedMeal,
  deleteRecipe,
  getFoodPreferences,
  getProfile,
  getRecipe,
  getWeekPlan,
  requireUser,
  saveCookbookMix,
  saveRecipe,
  updateRecipe,
} from "@/lib/data";
import { isPlannableWeek, localDate } from "@/lib/meal-plan";
import { fetchRecipePage } from "@/lib/recipe-fetch";
import { checkRecipeUrl, describeRecipePage, findRecipeData, pageText } from "@/lib/recipe-import";

function revalidateCookbook(id?: string) {
  revalidatePath("/recipes");
  if (id) revalidatePath(`/recipes/${id}`);
}

// ---------------------------------------------------------------------------
// Reading a recipe from somewhere else. Nothing is saved until it's reviewed.
// ---------------------------------------------------------------------------

export type RecipeRead = {
  draft?: RecipeDraftInput;
  /** A food in it they can't eat. It can still be saved, but plans won't use it. */
  blockedFood?: string;
  error?: string;
};

const READ_FAILED = "We couldn't read that just now. Please try again.";
const BAD_LINK =
  "That doesn't look like a link to a web page. Copy it from your browser's address bar.";
const PAGE_UNREADABLE =
  "We couldn't open that page. Some sites don't let apps read them, so try pasting the recipe instead.";

async function toDraft(
  recipe: ImportedRecipe,
  source: RecipeDraftInput["source"],
  sourceUrl: string | null = null,
): Promise<RecipeRead> {
  const draft: RecipeDraftInput = {
    ...recipe,
    cuisine: knownCuisine(recipe.cuisine),
    source,
    sourceUrl,
  };
  const blockedFood = unsafeRecipes([draft], await getFoodPreferences()).get(draft);
  return { draft, blockedFood };
}

const linkSchema = z.string(BAD_LINK).trim().min(1, BAD_LINK).max(2000, BAD_LINK);

/** The recipe on a web page: its recipe data when it has some, otherwise its text. */
export async function readRecipeLink(link: string): Promise<RecipeRead> {
  await requireUser();
  const parsed = linkSchema.safeParse(link);
  if (!parsed.success || !checkRecipeUrl(parsed.data)) return { error: BAD_LINK };

  const page = await fetchRecipePage(parsed.data);
  if (!page.ok) return { error: page.reason === "blocked" ? BAD_LINK : PAGE_UNREADABLE };

  const data = findRecipeData(page.html);
  const read = await readRecipeText(data ? describeRecipePage(data) : pageText(page.html));
  if (!read) return { error: READ_FAILED };
  if (!read.recipe) {
    return {
      error:
        "We couldn't find a recipe on that page. If it's a video, paste its caption or a screenshot instead.",
    };
  }
  return toDraft(read.recipe, "link", page.url);
}

const textSchema = z
  .string("Paste a recipe first.")
  .trim()
  .min(20, "Paste the whole recipe: its ingredients and steps.")
  .max(20_000, "That's longer than a recipe. Try pasting just the recipe part.");

/** A recipe pasted as text: from a note, a message, or a video's caption. */
export async function readRecipeTextAction(text: string): Promise<RecipeRead> {
  await requireUser();
  const parsed = textSchema.safeParse(text);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const read = await readRecipeText(parsed.data);
  if (!read) return { error: READ_FAILED };
  if (!read.recipe) {
    return { error: "We couldn't find a recipe in that. Include its ingredients and steps." };
  }
  return toDraft(read.recipe, "text");
}

// Photos are shrunk in the browser first; this only stops oversized uploads.
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** A recipe in photos of a cookbook page, recipe card, or screenshot. Keeps no photo. */
export async function readRecipePhotosAction(formData: FormData): Promise<RecipeRead> {
  await requireUser();
  const photos = formData.getAll("photo").filter((photo): photo is File => photo instanceof File);
  if (photos.length === 0) return { error: "Choose a photo of the recipe." };
  if (photos.length > MAX_RECIPE_PHOTOS) {
    return { error: `Choose up to ${MAX_RECIPE_PHOTOS} photos of one recipe.` };
  }
  if (photos.some((photo) => !PHOTO_TYPES.has(photo.type))) {
    return { error: "Use a JPEG or PNG photo." };
  }
  if (photos.some((photo) => photo.size > MAX_PHOTO_BYTES)) {
    return { error: "That photo is too large. Try a smaller one." };
  }

  const read = await readRecipePhotos(
    await Promise.all(
      photos.map(async (photo) => ({
        data: new Uint8Array(await photo.arrayBuffer()),
        mediaType: photo.type,
      })),
    ),
  );
  if (!read) return { error: READ_FAILED };
  if (!read.recipe) {
    return { error: "We couldn't read a recipe in that photo. Try a closer, brighter shot." };
  }
  return toDraft(read.recipe, "photo");
}

export type SaveRecipeState = { error?: string };

/** Saves a recipe the user reviewed, then opens it. */
export async function saveImportedRecipe(
  _prev: SaveRecipeState,
  formData: FormData,
): Promise<SaveRecipeState> {
  const draft = parseRecipeDraft(formData);
  if (!draft.success) return { error: "That recipe changed. Please read it again." };

  const saved = await saveRecipe(draft.data);
  if (!saved.ok) {
    return {
      error:
        saved.reason === "duplicate"
          ? `You already have a recipe called "${draft.data.title}".`
          : "We couldn't save that recipe. Please try again.",
    };
  }
  revalidateCookbook();
  redirect(`/recipes/${saved.id}`);
}

// ---------------------------------------------------------------------------
// When a recipe is planned
// ---------------------------------------------------------------------------

export type PlanRecipeState = { error?: string };

const planRecipeSchema = z.object({ id: z.guid(), weekStart: z.iso.date() });
const PLAN_FAILED = "We couldn't add that to your week. Please try again.";

/**
 * Asks for a recipe in this week or next. A week already planned gets it as
 * one more dinner right away; one not planned yet gets it when it's planned.
 * Either way, planning that week again keeps it.
 */
export async function planRecipe(
  _prev: PlanRecipeState,
  formData: FormData,
): Promise<PlanRecipeState> {
  const input = planRecipeSchema.safeParse({
    id: formData.get("id"),
    weekStart: formData.get("weekStart"),
  });
  if (!input.success || !isPlannableWeek(input.data.weekStart, localDate(new Date()))) {
    return { error: PLAN_FAILED };
  }
  const { id, weekStart } = input.data;

  const [recipe, plan, { householdSize }, preferences] = await Promise.all([
    getRecipe(id),
    getWeekPlan(weekStart),
    getProfile(),
    getFoodPreferences(),
  ]);
  if (!recipe) return { error: PLAN_FAILED };
  const blocked = unsafeRecipes([recipe], preferences).get(recipe);
  if (blocked) return { error: `This uses ${blocked}, which you can't eat.` };

  if (plan && !plan.meals.some((meal) => meal.title === recipe.title)) {
    const added = await addPlannedMeal(plan.id, {
      ...recipeAsDinner(recipe, householdSize),
      nights: 1,
    });
    if (!added.ok) {
      return {
        error:
          added.reason === "full"
            ? "That week already has seven dinners. Swap one for this recipe instead."
            : PLAN_FAILED,
      };
    }
  }
  const { ok } = await updateRecipe(id, { queuedFor: weekStart });
  if (!ok) return { error: PLAN_FAILED };

  revalidateCookbook(id);
  revalidatePath("/dashboard");
  revalidatePath("/groceries");
  return {};
}

const idSchema = z.guid();

/** Stops asking for a recipe in the week it was asked for. A week already planned keeps it. */
export async function unqueueRecipe(formData: FormData) {
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await updateRecipe(id.data, { queuedFor: null });
  revalidateCookbook(id.data);
}

/** Whether plans may bring a recipe back on their own. */
export async function setRecipeRotation(formData: FormData) {
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await updateRecipe(id.data, { rotate: formData.get("rotate") === "on" });
  revalidateCookbook(id.data);
}

/** Removes a recipe from the cookbook. Dinners already planned from it stay. */
export async function removeRecipe(formData: FormData) {
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  await deleteRecipe(id.data);
  revalidateCookbook();
  revalidatePath("/dashboard");
  redirect("/recipes");
}

/** How much of a week the signed-in user's recipes fill on their own. */
export async function saveCookbookMixAction(formData: FormData) {
  await saveCookbookMix(cookbookMixSchema.parse(formData.get("mix")));
  revalidateCookbook();
}
