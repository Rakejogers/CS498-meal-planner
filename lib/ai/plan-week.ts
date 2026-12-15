import "server-only";
import { generateText, Output } from "ai";
import {
  generatedPlanSchema,
  MIN_DINNERS_PER_WEEK,
  removeUnsafeMeals,
  UNITS,
  type GeneratedMeal,
} from "@/lib/meal-plan";
import {
  pickDinnerThemes,
  splitRepeatedProteins,
  usedUpProteins,
  type DinnerTheme,
  type Protein,
} from "@/lib/meal-variety";
import { NO_FEEDBACK, type MealFeedback, type SwapReason } from "@/lib/meal-feedback";
import { formatGroceryAmount } from "@/lib/groceries";
import { pantryForPlanning, remainingPantry, type PantryStock } from "@/lib/pantry";
import { DIETARY_RESTRICTIONS, type FoodPreferences } from "@/lib/preferences";
import { scaleMealQuantities } from "@/lib/meal-prep";
import { fakeMeals } from "./fake-meals";

// Plans dinners through the Vercel AI Gateway. The model picks the meals;
// lib/meal-plan.ts checks them, and nothing here touches the database.

export type PlanRequest = {
  dinners: number;
  /** Servings for every meal. */
  householdSize: number;
  /**
   * Nights each cooking session covers, in order. When a session covers more
   * than one night, the extra nights are leftovers and the pantry is reduced
   * by the whole batch.
   */
  nights?: number[];
  preferences: FoodPreferences;
  /** What's still on hand. Listed soonest to expire first, and reduced as dinners are kept. */
  pantry?: PantryStock[];
  /** Meal titles to leave out: this week's, recent weeks', and ones being swapped away. */
  avoid?: string[];
  /** Ingredients already on this week's list, to reuse where they fit. */
  shopping?: string[];
  /** A cuisine and style for each dinner, in order. planWeek picks them when left out. */
  themes?: DinnerTheme[];
  /** Cuisines from last week and the rest of this one, which come up less. */
  recentCuisines?: string[];
  /** Proteins the new dinners should leave to the rest of the week. */
  avoidProteins?: Protein[];
  /** What they thought of earlier dinners. */
  feedback?: MealFeedback;
  /** The dinner being swapped out and why, when this request replaces one. */
  swap?: { title: string; reason: SwapReason; totalMinutes: number; ingredients: string[] };
  /**
   * Dinners already decided, like recipes from their cookbook, for one night
   * at the household size. They take the last cooking sessions as they are,
   * and the model plans the rest around them. When this is given, even empty,
   * loved dinners come back through the cookbook instead of as themes.
   */
  saved?: PlannedDinner[];
};

/** Asks the model for meals. Null when it couldn't produce any. */
export type GenerateMeals = (request: PlanRequest) => Promise<GeneratedMeal[] | null>;

/**
 * A dinner ready to save: the recipe, its main protein, the cuisine it was
 * planned under, and the cookbook recipe it came from, if any.
 */
export type PlannedDinner = GeneratedMeal & { cuisine: string | null; recipeId?: string | null };

export type PlanResult = { ok: true; meals: PlannedDinner[] } | { ok: false };

const MODEL = "anthropic/claude-haiku-5.5";

// Everything about the user goes in the message.
const SYSTEM_PROMPT = `You plan a week of dinners for an ordinary home cook: someone making dinner after work, with everyday skills, a regular kitchen, and one trip to a normal supermarket.

What to cook:
- Plan exactly the number of dinners asked for, each a complete recipe, listed in the order asked.
- When the request is for cooking sessions, plan that many recipes, not one per night. Extra nights are leftovers of that cook. Write quantities for one dinner, and choose food that keeps and reheats.
- Each dinner comes with a theme: a cuisine and a style of dish. Cook a dish people really make at home in that cuisine and style, the kind of thing a good weeknight cookbook or a favorite takeout spot would serve. If the theme clashes with their dietary needs, keep the cuisine and change the style.
- A theme can instead bring back a dinner they loved. Cook that dish again, under the same title, adjusted only to fit this week's needs.
- Make every dinner something to look forward to. Each should have its own clear flavor: no two dinners in the same sauce or seasoning (not two tomato sauces, two creamy sauces, or two soy-ginger dishes), and a mix of cooking methods like roasting, searing, simmering, and stir-frying.
- Title dishes the way someone would say them at home ("Chicken and broccoli stir-fry", "Turkey chili"), not like a restaurant menu. No foams, reductions, gastriques, or ingredient lists in the title.
- Shop at a regular US supermarket. Bold, flavorful ingredients from the international or condiment aisle are welcome, like gochujang, miso, harissa, fish sauce, Thai curry paste, chipotles in adobo, or feta. Use only as many of them as their cooking style allows, and use each one in a second dinner when it fits so the jar gets used. Skip true specialty items like saffron, truffle, or exotic cuts of meat.
- Keep recipes simple: about 10 ingredients or fewer (not counting salt, pepper, and cooking oil), 4 to 7 short steps, and one or two pots or pans. No deep-frying, no from-scratch stock or pasta, no special equipment.
- totalMinutes includes prep. Keep every dinner within the time the request gives.
- mainProtein is the protein the dinner is built around. Use "other" only when none of the options fit. No protein carries more than two dinners in a week.

Shop once, waste little. Plan the week as one shopping list:
- Share the basics, not the flavor. Most produce, herbs, dairy, and opened packages should show up in at least two dinners, so nothing is bought for a single tablespoon and then thrown out, but each dinner should still taste like its own cuisine.
- Use up whole packages across the week: a bunch of cilantro, a bag of spinach, a block of cheddar, a tub of sour cream, a pack of tortillas, a can of coconut milk.
- A protein can carry two dinners if they taste different, like chicken thighs in tacos early in the week and in fried rice later.
- Give a shared ingredient the exact same name and unit in every dinner ("yellow onion", "each"), so the grocery list can add them up.
- When pantry ingredients are available, prefer dinners that use them when it still makes sense for the week.
- Pantry amounts are what is left. Dinners are planned in order, so a later dinner can use an ingredient only up to the amount still left after earlier dinners.
- Use ingredients that expire soonest before ones that keep. Do not plan more of a pantry ingredient than the amount listed, and keep that ingredient's name and unit.

Safety and preferences:
- Never use a food the cook can't eat, including hidden in sauces, stocks, spice blends, or garnishes. Follow every dietary need.
- Avoid foods they dislike.
- Foods they enjoy show their taste. Work them into two or three dinners where they fit the theme; the rest should be dishes they'd probably like but haven't mentioned.
- Never repeat a recently planned dinner or a close variation of one, like the same protein in the same style of dish.
- Learn from their feedback: cook more in the spirit of dinners they loved, and stay away from dinners like the ones they didn't enjoy or swapped out.

Format:
- Every recipe serves the number of people given, with quantities for that many servings.
- Ingredient names are plain grocery items in lowercase, like "yellow onion" or "chicken thighs". Prep goes in the steps, not the name.
- Quantities are numbers. Units are one of: ${UNITS.join(", ")}. Use "each" for whole items like eggs or lemons.
- Each ingredient's aisle is where a shopper finds it: produce (fresh fruit, vegetables, fresh herbs), meat-seafood, dairy-eggs (including cheese and butter), bakery (bread, tortillas, buns), pantry (grains, pasta, beans, canned goods, oils, vinegars, sauces, stock, baking supplies), spices (dried herbs, spices, salt, pepper), frozen, or other.
- Steps are short and plain, written for someone who isn't a trained cook.
- The summary is one friendly sentence about the dish.`;

const list = (items: string[]) => (items.length ? items.join(", ") : "none");

function formatPantryStock(stock: PantryStock[]) {
  return pantryForPlanning(stock)
    .map((item) => {
      const amount =
        item.unit === "each" ? `${formatGroceryAmount(item)} each` : formatGroceryAmount(item);
      const expires = item.expiresOn ? `, expires ${item.expiresOn}` : "";
      return `- ${item.name}: ${amount}${expires}`;
    })
    .join("\n");
}

function sessionLines(dinners: number, householdSize: number, nights: number[] | undefined) {
  const plan = Array.from({ length: dinners }, (_, index) => nights?.[index] ?? 1);
  if (plan.every((count) => count === 1)) {
    return `Plan ${dinners} ${dinners === 1 ? "dinner" : "dinners"} for ${householdSize} ${householdSize === 1 ? "person" : "people"}.`;
  }
  const people = `${householdSize} ${householdSize === 1 ? "person" : "people"}`;
  return [
    `Plan ${dinners} cooking ${dinners === 1 ? "session" : "sessions"} for ${people}.`,
    "Write every recipe for one dinner at that household size. Quantities are for one night only.",
    ...plan.map((count, index) => {
      const nightsLabel = count === 1 ? "1 night" : `${count} nights`;
      const pantryLimit =
        count > 1
          ? ` Use at most 1/${count} of each pantry amount, because the leftovers come from this cook.`
          : "";
      return `Session ${index + 1}: cooked once, eaten for ${nightsLabel}.${pantryLimit}`;
    }),
    "Pick food that keeps and reheats. Do not plan a separate recipe for a leftover night.",
  ].join("\n");
}

const COOKING_STYLE: Record<FoodPreferences["adventurousness"], string> = {
  classic:
    "They like familiar food. Cook the best-known dish of each theme's cuisine, and use at most one bold ingredient this week.",
  balanced:
    "Mostly familiar dinners with the odd new one. Use at most two bold ingredients this week.",
  adventurous:
    "They love trying new things. Regional and lesser-known dishes are welcome, and up to three bold ingredients this week.",
};

const SWAP_REASONS: Record<SwapReason, string> = {
  "not-in-mood": "they weren't feeling it",
  "too-similar": "it was too much like another dinner",
  "too-long": "it took too long",
  ingredient: "they didn't like an ingredient",
};

/** The quickest a swap for taking too long has to be, since some dinners can't go faster. */
const MIN_SWAP_MINUTES = 20;
/** How much quicker a swap for taking too long should be than the dinner it replaces. */
const SWAP_MINUTES_SAVED = 10;

/**
 * The most minutes, prep included, a dinner in this request should take: their
 * weeknight time, or less than the dinner being swapped out when it took too long.
 */
export function dinnerTimeLimit({ preferences, swap }: Pick<PlanRequest, "preferences" | "swap">) {
  const limit = preferences.weeknightMinutes;
  if (swap?.reason !== "too-long") return limit;
  return Math.min(limit, Math.max(MIN_SWAP_MINUTES, swap.totalMinutes - SWAP_MINUTES_SAVED));
}

function themeLine(theme: DinnerTheme, index: number) {
  return "format" in theme
    ? `${index + 1}. ${theme.cuisine}: ${theme.format}`
    : `${index + 1}. Bring back a dinner they loved: ${theme.favorite}`;
}

function swapLines({ title, reason, ingredients }: NonNullable<PlanRequest["swap"]>) {
  const why = `This dinner replaces "${title}", which they swapped out because ${SWAP_REASONS[reason]}.`;
  switch (reason) {
    case "too-similar":
      return `${why} Make it clearly different from the rest of the week in cuisine, protein, and flavor.`;
    case "ingredient":
      return `${why} Its ingredients were: ${ingredients.join(", ")}. Build the new dinner from different main ingredients: a different protein, vegetables, cheese, and sauce.`;
    case "too-long":
      return `${why} Make it noticeably quicker and simpler.`;
    case "not-in-mood":
      return `${why} Pick something with a different feel.`;
  }
}

function describeRequest(request: PlanRequest) {
  const {
    dinners,
    householdSize,
    nights,
    preferences,
    pantry = [],
    avoid = [],
    shopping = [],
    themes = [],
    avoidProteins = [],
    feedback = NO_FEEDBACK,
    swap,
  } = request;
  // The hint spells out less familiar diets, e.g. "Jain (No meat or root vegetables)".
  const restrictions = DIETARY_RESTRICTIONS.filter((option) =>
    preferences.dietaryRestrictions.includes(option.value),
  ).map((option) => `${option.label} (${option.hint})`);
  const sessions = nights?.slice(0, dinners).some((count) => count > 1);
  const minutes = dinnerTimeLimit(request);

  return [
    sessionLines(dinners, householdSize, nights),
    `Dietary needs: ${list(restrictions)}`,
    `Can't eat: ${list(preferences.cannotEat)}`,
    `Dislikes: ${list(preferences.dislikes)}`,
    `Foods they enjoy: ${list(preferences.likes)}`,
    `Cooking style: ${COOKING_STYLE[preferences.adventurousness]}`,
    `Time: every dinner takes ${minutes} minutes or less, prep included.`,
    themes.length
      ? `Themes, one per ${sessions ? "cooking session" : "dinner"}, in order:\n${themes.map(themeLine).join("\n")}`
      : "",
    swap ? swapLines(swap) : "",
    pantry.length
      ? `Pantry still on hand, soonest to expire first:\n${formatPantryStock(pantry)}`
      : "",
    feedback.loved.length
      ? `Dinners they loved: ${feedback.loved.map((meal) => meal.title).join("; ")}`
      : "",
    feedback.disliked.length
      ? `Dinners they didn't enjoy, so nothing like these: ${feedback.disliked.join("; ")}`
      : "",
    feedback.swaps.length
      ? `Dinners they recently swapped out: ${feedback.swaps.map((swapped) => `${swapped.title} (${SWAP_REASONS[swapped.reason]})`).join("; ")}`
      : "",
    avoid.length
      ? `Recently planned, so don't repeat these or close variations: ${avoid.join("; ")}`
      : "",
    avoidProteins.length
      ? `The rest of the week already covers these proteins, so use others: ${avoidProteins.join(", ")}`
      : "",
    shopping.length
      ? `These dinners join a week already buying: ${shopping.join(", ")}. Reuse those ingredients where they fit.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export const generateMeals: GenerateMeals = async (request) => {
  try {
    const { output } = await generateText({
      model: MODEL,
      // Planning dinners doesn't need extended thinking: with it off, a week
      // comes back in about 11s instead of 28s, at under half the cost, with
      // the same quality in our model comparison.
      reasoning: "low",
      maxOutputTokens: 16000,
      output: Output.object({ schema: generatedPlanSchema }),
      system: SYSTEM_PROMPT,
      prompt: describeRequest(request),
    });
    return output.meals;
  } catch (error) {
    // API errors (after the SDK's own retries) and output that fails the schema.
    console.error("generateMeals failed:", error instanceof Error ? error.message : error);
    return null;
  }
};

const unique = <T>(items: T[]) => [...new Set(items)];

/**
 * Plans a week: saved dinners take the last cooking sessions as they are, and
 * the rest are new. New dinners share the saved ones' shopping, steer clear
 * of their proteins and cuisines, and use only the pantry they leave. A week
 * can come back a dinner or two short, but never below MIN_DINNERS_PER_WEEK.
 */
export async function planWeek(
  request: PlanRequest,
  generate: GenerateMeals = process.env.PLAN_GENERATOR === "fake" ? fakeMeals : generateMeals,
): Promise<PlanResult> {
  const saved = (request.saved ?? []).slice(0, request.dinners);
  const count = request.dinners - saved.length;
  const minimum = Math.min(request.dinners, MIN_DINNERS_PER_WEEK) - saved.length;
  if (count === 0) return { ok: true, meals: saved };
  if (saved.length === 0) return planNewDinners(request, generate, [], minimum);

  const savedNights = saved.map((_, index) => request.nights?.[count + index] ?? 1);
  const planned = await planNewDinners(
    {
      ...request,
      dinners: count,
      nights: request.nights?.slice(0, count),
      avoid: [...(request.avoid ?? []), ...saved.map((meal) => meal.title)],
      recentCuisines: unique([
        ...(request.recentCuisines ?? []),
        ...saved.flatMap((meal) => (meal.cuisine ? [meal.cuisine] : [])),
      ]),
      avoidProteins: unique([...(request.avoidProteins ?? []), ...usedUpProteins(saved)]),
      shopping: unique([
        ...(request.shopping ?? []),
        ...saved.flatMap((meal) => meal.ingredients.map((ingredient) => ingredient.name)),
      ]),
      // Saved dinners are cooked from the pantry too, for every night they cover.
      pantry: remainingPantry(
        request.pantry ?? [],
        saved.map((meal, index) => scaleMealQuantities(meal, savedNights[index])),
      ).filter((item) => item.quantity > 0),
    },
    generate,
    saved,
    minimum,
  );
  // Enough saved dinners still make a week when no new ones came.
  if (!planned.ok) return minimum <= 0 ? { ok: true, meals: saved } : planned;
  return { ok: true, meals: [...planned.meals, ...saved] };
}

/**
 * Plans new dinners: gives each its own cuisine and style, asks for dinners,
 * drops any that use a food the user can't eat or lean on a protein too often
 * (counting `kept` dinners), and asks once more to fill the gaps. If the retry
 * still comes up short, dinners dropped only for repeating a protein fill in.
 * Fails when fewer than `minimum` come back.
 */
async function planNewDinners(
  request: PlanRequest,
  generate: GenerateMeals,
  kept: PlannedDinner[],
  minimum: number,
): Promise<PlanResult> {
  const avoid = [...(request.avoid ?? [])];
  const meals: PlannedDinner[] = [];
  const repeated: PlannedDinner[] = [];

  /** Keeps the safe, varied dinners and returns the themes of the ones it didn't keep. */
  const add = (dinners: GeneratedMeal[] | null, themes: DinnerTheme[]) => {
    // Dinners come back in theme order, so each one was planned under the theme at its place.
    const generated = (dinners ?? []).map((meal, index) => ({
      ...meal,
      cuisine: themes[index]?.cuisine ?? null,
    }));
    const { safe, removed } = removeUnsafeMeals(generated, request.preferences);
    for (const { meal, food } of removed) {
      console.warn(`planWeek: dropped "${meal.title}" for using ${food}`);
    }
    const split = splitRepeatedProteins(safe, [...kept, ...meals]);
    meals.push(...split.varied);
    repeated.push(...split.repeated);
    avoid.push(...safe.map((meal) => meal.title), ...removed.map(({ meal }) => meal.title));
    // A theme is free again when its dinner was dropped or never came.
    return themes.filter((_, index) => !split.varied.includes(generated[index]));
  };

  const { preferences, feedback = NO_FEEDBACK } = request;
  const recent = new Set(avoid.map((title) => title.toLowerCase()));
  const themes =
    request.themes ??
    pickDinnerThemes(request.dinners, {
      dietaryRestrictions: preferences.dietaryRestrictions,
      favoriteCuisines: preferences.cuisines,
      recentCuisines: request.recentCuisines,
      adventurousness: preferences.adventurousness,
      // A loved dinner comes back once it hasn't been planned for a while,
      // through the cookbook when the request has one.
      favorites: request.saved
        ? []
        : feedback.loved.filter((meal) => !recent.has(meal.title.toLowerCase())),
    });
  const freeThemes = add(await generate({ ...request, themes }), themes);

  if (meals.length < request.dinners) {
    // The fill-in dinners share the same shopping trip as the ones kept.
    const shopping = [...new Set(meals.flatMap((meal) => meal.ingredients.map((i) => i.name)))];
    const missing = request.dinners - meals.length;
    const fillThemes = freeThemes.slice(0, missing);
    add(
      await generate({
        ...request,
        dinners: missing,
        avoid: [...avoid],
        shopping,
        themes: fillThemes,
        avoidProteins: unique([
          ...(request.avoidProteins ?? []),
          ...usedUpProteins([...kept, ...meals]),
        ]),
        // The fill-in dinners can use only what the dinners already kept did not.
        nights: request.nights?.slice(meals.length),
        pantry: remainingPantry(
          request.pantry ?? [],
          meals.map((meal, index) => scaleMealQuantities(meal, request.nights?.[index] ?? 1)),
        ).filter((item) => item.quantity > 0),
      }),
      fillThemes,
    );
  }
  // A repeated protein beats a missing dinner.
  meals.push(...repeated);

  if (meals.length === 0 || meals.length < minimum) return { ok: false };
  return { ok: true, meals: meals.slice(0, request.dinners) };
}
