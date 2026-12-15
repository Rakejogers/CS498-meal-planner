import "server-only";
import { generateText, Output, type ModelMessage } from "ai";
import { z } from "zod";
import { mealSchema, UNITS } from "@/lib/meal-plan";
import { CUISINE_NAMES, PROTEINS } from "@/lib/meal-variety";
import { MAX_HOUSEHOLD_SIZE } from "@/lib/household";

// Turns a recipe someone found elsewhere (pasted text, photos of a cookbook
// page or recipe card, or a web page) into the same shape as a planned dinner,
// through the Vercel AI Gateway. The model only reads and tidies; nothing here
// saves, and the user reviews the result first.

/** Tidying text into a recipe is plain extraction, so the fast model is plenty. */
const TEXT_MODEL = "anthropic/claude-haiku-5.5";
/** Photos need the stronger eye: handwriting, small print, pages at an angle. */
const PHOTO_MODEL = "anthropic/claude-opus-5.5";

const OTHER_CUISINE = "Other";

// No transforms: this schema is also sent to the model as the output format.
export const importedRecipeSchema = mealSchema.extend({
  mainProtein: z.enum(PROTEINS),
  cuisine: z.enum([CUISINE_NAMES[0], ...CUISINE_NAMES.slice(1), OTHER_CUISINE]),
});

const readSchema = z.object({ recipe: importedRecipeSchema.nullable() });

export type ImportedRecipe = z.infer<typeof importedRecipeSchema>;

const SYSTEM_PROMPT = `You turn a recipe from a cookbook, a website, a video caption, or someone's notes into a clean recipe card for a home meal planner.

Stay faithful:
- Keep the cook's recipe: the same dish, ingredients, amounts, and method. Don't add ingredients, swap them, or "improve" the dish.
- If there's no recipe here (just a photo of food, an article, an ad, or a list without a method), return recipe as null.
- If there are several recipes, take the main dish. Fold a sauce or topping that's part of it into the same card.

The card:
- title: the dish's name as a home cook would say it, under 80 characters. Drop words like "The Best", "Easy", or the author's name.
- summary: one friendly sentence about the dish, under 200 characters.
- servings: how many people it serves, as written. If it doesn't say, estimate from the amounts. Between 1 and ${MAX_HOUSEHOLD_SIZE}.
- totalMinutes: the total time with prep, as written, or your best estimate. Between 5 and 240.
- mainProtein: the protein the dish is built around. Use "other" only when none of the options fit.
- cuisine: the closest match from the list, or "${OTHER_CUISINE}".

Ingredients (at most 30):
- Names are plain grocery items in lowercase, like "yellow onion", "chicken thighs", "olive oil". Prep words ("diced", "softened", "divided") and brands go in the steps, not the name.
- Quantities are numbers: "1 1/2" is 1.5, "½" is 0.5. For a range, use the larger number.
- Units are one of: ${UNITS.join(", ")}. Use "each" for whole items like eggs or lemons, and "can" for canned goods. Convert others (a stick of butter is 4 oz, a pound is 1 lb).
- "To taste" or unmeasured: give a small sensible amount, like 1 pinch of salt or 1 tbsp of oil.
- Combine an ingredient listed twice into one line.
- Aisle is where a shopper finds it: produce (fresh fruit, vegetables, fresh herbs), meat-seafood, dairy-eggs (including cheese and butter), bakery (bread, tortillas, buns), pantry (grains, pasta, beans, canned goods, oils, vinegars, sauces, stock, baking supplies), spices (dried herbs, spices, salt, pepper), frozen, or other.

Steps (at most 20, each under 400 characters):
- Short and plain, in order, keeping the temperatures, times, and doneness cues.
- Merge tiny steps when there are too many. Leave out serving suggestions, stories, and notes about the blog.`;

type Read = { recipe: ImportedRecipe | null } | null;

async function read(model: string, messages: ModelMessage[]): Promise<Read> {
  try {
    const { output } = await generateText({
      model,
      reasoning: "low",
      maxOutputTokens: 8000,
      output: Output.object({ schema: readSchema }),
      system: SYSTEM_PROMPT,
      messages,
    });
    return output;
  } catch (error) {
    console.error(`readRecipe (${model}) failed:`, error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * A recipe pasted in as text, or the text of a web page. Null when the model
 * failed; `recipe` is null when there was no recipe to find.
 */
export async function readRecipeText(text: string): Promise<Read> {
  if (process.env.PLAN_GENERATOR === "fake") return fakeRead(text);
  return read(TEXT_MODEL, [{ role: "user", content: `Here's the recipe:\n\n${text}` }]);
}

export type RecipePhoto = { data: Uint8Array; mediaType: string };

/** A recipe in photos of a cookbook page, recipe card, or screen. */
export async function readRecipePhotos(photos: RecipePhoto[]): Promise<Read> {
  if (process.env.PLAN_GENERATOR === "fake") return fakeRead("Recipe from a photo");
  return read(PHOTO_MODEL, [
    {
      role: "user",
      content: [
        ...photos.map((photo) => ({
          type: "file" as const,
          data: photo.data,
          mediaType: photo.mediaType,
        })),
        {
          type: "text" as const,
          text: "These photos show one recipe, maybe across more than one page. Read it into a recipe card. Don't guess at words you can't read.",
        },
      ],
    },
  ]);
}

/** Whether a cuisine the model chose is one plans know about. */
export const knownCuisine = (cuisine: string) => (cuisine === OTHER_CUISINE ? null : cuisine);

// Stands in for the model when PLAN_GENERATOR=fake (Playwright), like
// lib/ai/fake-meals.ts: the first line becomes the title.
function fakeRead(text: string): Read {
  const title = text
    .split("\n")
    .map((line) => line.replace(/^title:\s*/i, "").trim())
    .find(Boolean)
    ?.slice(0, 80);
  if (!title) return { recipe: null };
  return {
    recipe: {
      title,
      summary: "A recipe for tests.",
      totalMinutes: 25,
      servings: 4,
      mainProtein: "beans or lentils",
      cuisine: "Mexican",
      ingredients: [
        { name: "black beans", quantity: 2, unit: "can", aisle: "pantry" },
        { name: "tortillas", quantity: 8, unit: "each", aisle: "bakery" },
        { name: "cilantro", quantity: 1, unit: "bunch", aisle: "produce" },
      ],
      steps: ["Warm the beans.", "Fill the tortillas."],
    },
  };
}
