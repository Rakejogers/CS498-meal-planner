import { z } from "zod";
import { MAX_HOUSEHOLD_SIZE, MIN_HOUSEHOLD_SIZE } from "@/lib/household";
import { mealSchema, removeUnsafeMeals, type Meal, type Unit } from "@/lib/meal-plan";
import {
  CUISINE_NAMES,
  MAX_DINNERS_PER_PROTEIN,
  PROTEINS,
  weightedShuffle,
  type Protein,
} from "@/lib/meal-variety";
import { isPantryAvailable } from "@/lib/pantry";
import type { FoodPreferences } from "@/lib/preferences";

// The cookbook: recipes a user keeps and the rules for bringing them back into
// a week. Plans use a saved recipe as it is, scaled to the household, so the
// dinner they liked is the dinner they get. Which recipes come back, and how
// many, is decided here rather than by the model.

/** How much of a week saved recipes may fill on their own. */
export const COOKBOOK_MIXES = [
  { value: "new", label: "Mostly new", hint: "One of your recipes most weeks" },
  { value: "mix", label: "Half and half", hint: "About half the week from your recipes" },
  { value: "favorites", label: "Mostly mine", hint: "All but one dinner from your recipes" },
] as const;

export type CookbookMix = (typeof COOKBOOK_MIXES)[number]["value"];

export const DEFAULT_COOKBOOK_MIX: CookbookMix = "new";

/** A saved or submitted mix, or the default when it isn't one we offer. */
export const cookbookMixSchema = z
  .enum(COOKBOOK_MIXES.map((mix) => mix.value) as [CookbookMix, ...CookbookMix[]])
  .catch(DEFAULT_COOKBOOK_MIX);

export const RECIPE_SOURCES = ["plan", "link", "photo", "text"] as const;
export type RecipeSource = (typeof RECIPE_SOURCES)[number];

/** A recipe in the cookbook, written for one dinner at `servings`. */
export type Recipe = Meal & {
  id: string;
  cuisine: string | null;
  mainProtein: Protein | null;
  source: RecipeSource;
  sourceUrl: string | null;
  /** The Monday of a week they asked for it in, or null. */
  queuedFor: string | null;
  /** Whether plans may bring it back on their own. */
  rotate: boolean;
  createdAt: string;
  /** The Monday of the latest week it was planned in, or null if it never was. */
  lastPlanned: string | null;
  /** How many times they've made it from a plan. */
  timesCooked: number;
};

/** The fewest dinners in a week before "Mostly new" brings one recipe back. */
const MIN_DINNERS_FOR_ONE = 3;

/** How many dinners in a week of `slots` cooks saved recipes fill on their own. */
export function savedRecipeTarget(slots: number, mix: CookbookMix) {
  switch (mix) {
    case "new":
      return slots >= MIN_DINNERS_FOR_ONE ? 1 : 0;
    case "mix":
      return Math.floor(slots / 2);
    case "favorites":
      return Math.max(0, slots - 1);
  }
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * A scaled amount rounded the way a cook would measure it: whole cloves and
 * slices, half onions and cans, quarter cups and spoons, whole grams. Never
 * rounds down to nothing.
 */
function roundAmount(quantity: number, unit: Unit) {
  switch (unit) {
    case "clove":
    case "slice":
    case "pinch":
      return Math.max(1, Math.round(quantity));
    case "each":
    case "can":
    case "bunch":
      return Math.max(0.5, roundTo(quantity, 0.5));
    case "tsp":
    case "tbsp":
    case "cup":
      return quantity < 0.25 ? Math.max(0.125, roundTo(quantity, 0.125)) : roundTo(quantity, 0.25);
    case "g":
    case "ml":
      return Math.max(1, Math.round(quantity));
    default:
      return Math.max(0.01, cents(quantity));
  }
}

/**
 * The recipe rewritten for `servings` people, within the household range.
 * Amounts scale with it and round to something measurable.
 */
export function scaleRecipe<T extends Meal>(recipe: T, servings: number): T {
  const target = Math.min(MAX_HOUSEHOLD_SIZE, Math.max(MIN_HOUSEHOLD_SIZE, Math.round(servings)));
  if (target === recipe.servings) return recipe;
  const factor = target / recipe.servings;
  return {
    ...recipe,
    servings: target,
    ingredients: recipe.ingredients.map((ingredient) => ({
      ...ingredient,
      quantity: roundAmount(ingredient.quantity * factor, ingredient.unit),
    })),
  };
}

/**
 * One night's worth of a planned dinner. A batch cook's amounts cover every
 * night it feeds; a saved recipe is for one.
 */
export function perDinner<T extends Meal>(meal: T, nights: number): T {
  if (nights <= 1) return meal;
  return {
    ...meal,
    ingredients: meal.ingredients.map((ingredient) => ({
      ...ingredient,
      quantity: Math.max(0.01, cents(ingredient.quantity / nights)),
    })),
  };
}

// ---------------------------------------------------------------------------
// Bringing recipes back
// ---------------------------------------------------------------------------

type Safety = Pick<FoodPreferences, "cannotEat" | "dietaryRestrictions">;

/** Recipes that use a food they can't eat, with the food, so the cookbook can say why. */
export function unsafeRecipes<T extends Meal>(recipes: T[], preferences: Safety) {
  return new Map(
    removeUnsafeMeals(recipes, preferences).removed.map(({ meal, food }) => [meal, food]),
  );
}

const lower = (titles: readonly string[]) => new Set(titles.map((title) => title.toLowerCase()));

/** Whole weeks from `from` to `to`, both Mondays. */
const weeksBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / (7 * 24 * 60 * 60 * 1000));

export type PickOptions = {
  /** The Monday of the week being planned. */
  weekStart: string;
  /** The Monday of the current week. Recipes asked for in a week from here on are spoken for. */
  thisWeek: string;
  /** How many cooks the week has. */
  slots: number;
  mix: CookbookMix;
  /** Titles planned in recent weeks and the weeks around this one, which wait their turn. */
  recentTitles: readonly string[];
  /** Titles they said they didn't enjoy. */
  disliked: readonly string[];
  preferences: Safety & Pick<FoodPreferences, "weeknightMinutes">;
  /** Foods they have on hand, which make a recipe that uses them more likely. */
  pantry?: ReadonlySet<string>;
  random?: () => number;
};

/** A recipe imported but never planned: they brought it in to try it. */
const NOT_TRIED_WEIGHT = 3;
/** Recipes over their weeknight time still come back, just less often. */
const TOO_LONG_WEIGHT = 0.4;
/** Each pantry food a recipe uses makes it this much likelier, up to PANTRY_MATCH_LIMIT. */
const PANTRY_MATCH_WEIGHT = 0.25;
const PANTRY_MATCH_LIMIT = 4;

function rotationWeight(recipe: Recipe, options: PickOptions) {
  // The longer since it was last planned, the likelier, up to three times as likely.
  let weight = recipe.lastPlanned
    ? 1 + Math.min(12, weeksBetween(recipe.lastPlanned, options.weekStart)) / 6
    : recipe.source === "plan"
      ? 1
      : NOT_TRIED_WEIGHT;
  if (recipe.totalMinutes > options.preferences.weeknightMinutes) weight *= TOO_LONG_WEIGHT;
  if (options.pantry?.size) {
    const pantry = options.pantry;
    const matches = recipe.ingredients.filter((ingredient) =>
      isPantryAvailable(ingredient.name, pantry),
    ).length;
    weight *= 1 + PANTRY_MATCH_WEIGHT * Math.min(PANTRY_MATCH_LIMIT, matches);
  }
  return weight;
}

/**
 * The saved recipes for a week, in order: every one they asked for in this
 * week first (oldest request first), then ones the cookbook brings back on
 * its own until the week's mix is filled. A recipe that uses a food they can't
 * eat never comes back. One brought back on its own also hasn't been planned
 * recently, isn't one they disliked, isn't asked for in another week, and
 * doesn't push a protein past two dinners.
 */
export function pickSavedRecipes(recipes: readonly Recipe[], options: PickOptions): Recipe[] {
  const { weekStart, thisWeek, slots, mix, preferences, random = Math.random } = options;
  if (slots <= 0) return [];
  const { safe } = removeUnsafeMeals([...recipes], preferences);

  const queued = safe
    .filter((recipe) => recipe.queuedFor === weekStart)
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, slots);

  const wanted = Math.min(slots, savedRecipeTarget(slots, mix)) - queued.length;
  if (wanted <= 0) return queued;

  const recent = lower(options.recentTitles);
  const disliked = lower(options.disliked);
  const candidates = safe.filter(
    (recipe) =>
      recipe.rotate &&
      !queued.includes(recipe) &&
      // Asked for in this week or one still to come: that week gets it.
      !(recipe.queuedFor && recipe.queuedFor >= thisWeek) &&
      !recent.has(recipe.title.toLowerCase()) &&
      !disliked.has(recipe.title.toLowerCase()),
  );

  const proteins = new Map<Protein, number>();
  const count = (protein: Protein | null) =>
    protein && protein !== "other" && proteins.set(protein, (proteins.get(protein) ?? 0) + 1);
  queued.forEach((recipe) => count(recipe.mainProtein));

  const picked: Recipe[] = [];
  for (const recipe of weightedShuffle(candidates, (r) => rotationWeight(r, options), random)) {
    if (picked.length === wanted) break;
    const protein = recipe.mainProtein;
    if (protein && protein !== "other" && (proteins.get(protein) ?? 0) >= MAX_DINNERS_PER_PROTEIN) {
      continue;
    }
    picked.push(recipe);
    count(protein);
  }
  return [...queued, ...picked];
}

/** How many saved recipes the swap dialog offers. */
export const SWAP_SUGGESTIONS = 3;

/**
 * Saved recipes to offer in place of a dinner: safe to eat, not already in the
 * week, and not ones they disliked. Ones never planned come first (newest
 * first), then the longest since they were planned.
 */
export function swapSuggestions(
  recipes: readonly Recipe[],
  {
    weekTitles,
    disliked,
    preferences,
  }: { weekTitles: readonly string[]; disliked: readonly string[]; preferences: Safety },
) {
  const taken = lower([...weekTitles, ...disliked]);
  return removeUnsafeMeals([...recipes], preferences)
    .safe.filter((recipe) => !taken.has(recipe.title.toLowerCase()))
    .toSorted((a, b) => {
      if (a.lastPlanned && b.lastPlanned) return a.lastPlanned.localeCompare(b.lastPlanned);
      if (a.lastPlanned) return 1;
      if (b.lastPlanned) return -1;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, SWAP_SUGGESTIONS);
}

/**
 * A saved recipe as a dinner for `householdSize` people: the recipe scaled to
 * them, tagged with its cuisine, main protein, and where it came from.
 */
export function recipeAsDinner(recipe: Recipe, householdSize: number) {
  const scaled = scaleRecipe(recipe, householdSize);
  return {
    title: scaled.title,
    summary: scaled.summary,
    totalMinutes: scaled.totalMinutes,
    servings: scaled.servings,
    ingredients: scaled.ingredients,
    steps: scaled.steps,
    cuisine: recipe.cuisine,
    mainProtein: recipe.mainProtein ?? ("other" as const),
    recipeId: recipe.id,
  };
}

// ---------------------------------------------------------------------------
// Imported recipes, between reading and saving
// ---------------------------------------------------------------------------

/** Photos read for one recipe: a page or two of a cookbook, or a card front and back. */
export const MAX_RECIPE_PHOTOS = 4;

/**
 * A recipe read from a link, photo, or text, as the review form sends it back
 * to be saved. The link must be a web address, since the recipe page links to it.
 */
export const recipeDraftSchema = mealSchema.extend({
  mainProtein: z.enum(PROTEINS).nullable().catch(null),
  cuisine: z
    .enum(CUISINE_NAMES as [string, ...string[]])
    .nullable()
    .catch(null),
  source: z.enum(["link", "photo", "text"]),
  sourceUrl: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .nullable(),
});

export type RecipeDraftInput = z.infer<typeof recipeDraftSchema>;

/** Reads the draft the review form submitted as JSON in a "recipe" field. */
export function parseRecipeDraft(formData: FormData) {
  try {
    return recipeDraftSchema.safeParse(JSON.parse(String(formData.get("recipe") ?? "")));
  } catch {
    return recipeDraftSchema.safeParse(null);
  }
}

/** Where a recipe came from, for its card: "From seriouseats.com", "From a photo". */
export function recipeSourceLabel(recipe: Pick<Recipe, "source" | "sourceUrl">) {
  switch (recipe.source) {
    case "link": {
      try {
        return `From ${new URL(recipe.sourceUrl ?? "").hostname.replace(/^www\./, "")}`;
      } catch {
        return "From the web";
      }
    }
    case "photo":
      return "From a photo";
    case "text":
      return "Pasted in";
    case "plan":
      return "From your plans";
  }
}
