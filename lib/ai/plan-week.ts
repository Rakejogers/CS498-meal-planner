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
  /** Proteins that already carry as many dinners as they can this week. */
  usedUpProteins?: Protein[];
};

/** Asks the model for meals. Null when it couldn't produce any. */
export type GenerateMeals = (request: PlanRequest) => Promise<GeneratedMeal[] | null>;

export type PlanResult = { ok: true; meals: GeneratedMeal[] } | { ok: false };

const MODEL = "anthropic/claude-haiku-5.5";

// Everything about the user goes in the message.
const SYSTEM_PROMPT = `You plan a week of dinners for an ordinary home cook: someone making dinner after work, with everyday skills, a regular kitchen, and one trip to a normal supermarket.

What to cook:
- Plan exactly the number of dinners asked for, each a complete recipe, listed in the order asked.
- When the request is for cooking sessions, plan that many recipes, not one per night. Extra nights are leftovers of that cook. Write quantities for one dinner, and choose food that keeps and reheats.
- Each dinner comes with a theme: a cuisine and a style of dish. Cook a dish people really make at home in that cuisine and style, the kind of thing a good weeknight cookbook or a favorite takeout spot would serve. If the theme clashes with their dietary needs, keep the cuisine and change the style.
- Make every dinner something to look forward to. Each should have its own clear flavor: no two dinners in the same sauce or seasoning (not two tomato sauces, two creamy sauces, or two soy-ginger dishes), and a mix of cooking methods like roasting, searing, simmering, and stir-frying.
- Title dishes the way someone would say them at home ("Chicken and broccoli stir-fry", "Turkey chili"), not like a restaurant menu. No foams, reductions, gastriques, or ingredient lists in the title.
- Shop at a regular US supermarket. Bold, flavorful ingredients from the international or condiment aisle are welcome, like gochujang, miso, harissa, fish sauce, Thai curry paste, chipotles in adobo, or feta. Use at most two of them a week, and use each one in a second dinner when it fits so the jar gets used. Skip true specialty items like saffron, truffle, or exotic cuts of meat.
- Keep recipes simple: about 10 ingredients or fewer (not counting salt, pepper, and cooking oil), 4 to 7 short steps, and one or two pots or pans. No deep-frying, no from-scratch stock or pasta, no special equipment.
- totalMinutes includes prep. Most dinners take 30 to 40 minutes; none take more than an hour.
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

function describeRequest({
  dinners,
  householdSize,
  nights,
  preferences,
  pantry = [],
  avoid = [],
  shopping = [],
  themes = [],
  usedUpProteins = [],
}: PlanRequest) {
  // The hint spells out less familiar diets, e.g. "Jain (No meat or root vegetables)".
  const restrictions = DIETARY_RESTRICTIONS.filter((option) =>
    preferences.dietaryRestrictions.includes(option.value),
  ).map((option) => `${option.label} (${option.hint})`);

  return [
    sessionLines(dinners, householdSize, nights),
    `Dietary needs: ${list(restrictions)}`,
    `Can't eat: ${list(preferences.cannotEat)}`,
    `Dislikes: ${list(preferences.dislikes)}`,
    `Foods they enjoy: ${list(preferences.likes)}`,
    themes.length
      ? `Themes, one per ${nights?.slice(0, dinners).some((count) => count > 1) ? "cooking session" : "dinner"}, in order:\n${themes.map((theme, index) => `${index + 1}. ${theme.cuisine}: ${theme.format}`).join("\n")}`
      : "",
    pantry.length
      ? `Pantry still on hand, soonest to expire first:\n${formatPantryStock(pantry)}`
      : "",
    avoid.length
      ? `Recently planned, so don't repeat these or close variations: ${avoid.join("; ")}`
      : "",
    usedUpProteins.length
      ? `These proteins already carry two dinners this week, so use others: ${usedUpProteins.join(", ")}`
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

/**
 * Plans a week: gives each dinner its own cuisine and style, asks for dinners,
 * drops any that use a food the user can't eat or lean on a protein too often,
 * and asks once more to fill the gaps. If the retry still comes up short,
 * dinners dropped only for repeating a protein fill in. A week can come back a
 * dinner or two short, but never below MIN_DINNERS_PER_WEEK.
 */
export async function planWeek(
  request: PlanRequest,
  generate: GenerateMeals = process.env.PLAN_GENERATOR === "fake" ? fakeMeals : generateMeals,
): Promise<PlanResult> {
  const avoid = [...(request.avoid ?? [])];
  const meals: GeneratedMeal[] = [];
  const repeated: GeneratedMeal[] = [];

  /** Keeps the safe, varied dinners and returns the themes of the ones it didn't keep. */
  const add = (generated: GeneratedMeal[], themes: DinnerTheme[]) => {
    const { safe, removed } = removeUnsafeMeals(generated, request.preferences);
    for (const { meal, food } of removed) {
      console.warn(`planWeek: dropped "${meal.title}" for using ${food}`);
    }
    const split = splitRepeatedProteins(safe, meals);
    meals.push(...split.varied);
    repeated.push(...split.repeated);
    avoid.push(...safe.map((meal) => meal.title), ...removed.map(({ meal }) => meal.title));
    // Dinners come back in theme order, so a theme is free again when its dinner was dropped or never came.
    return themes.filter((_, index) => !split.varied.includes(generated[index]));
  };

  const themes =
    request.themes ?? pickDinnerThemes(request.dinners, request.preferences.dietaryRestrictions);
  const freeThemes = add((await generate({ ...request, themes })) ?? [], themes);

  if (meals.length < request.dinners) {
    // The fill-in dinners share the same shopping trip as the ones kept.
    const shopping = [...new Set(meals.flatMap((meal) => meal.ingredients.map((i) => i.name)))];
    const missing = request.dinners - meals.length;
    const fillThemes = freeThemes.slice(0, missing);
    add(
      (await generate({
        ...request,
        dinners: missing,
        avoid: [...avoid],
        shopping,
        themes: fillThemes,
        usedUpProteins: usedUpProteins(meals),
        // The fill-in dinners can use only what the dinners already kept did not.
        nights: request.nights?.slice(meals.length),
        pantry: remainingPantry(
          request.pantry ?? [],
          meals.map((meal, index) => scaleMealQuantities(meal, request.nights?.[index] ?? 1)),
        ).filter((item) => item.quantity > 0),
      })) ?? [],
      fillThemes,
    );
  }
  // A repeated protein beats a missing dinner.
  meals.push(...repeated);

  if (meals.length < Math.min(request.dinners, MIN_DINNERS_PER_WEEK)) return { ok: false };
  return { ok: true, meals: meals.slice(0, request.dinners) };
}
