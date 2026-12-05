import type { DietaryRestriction } from "@/lib/preferences";

// Variety for a week of dinners. Asked to "vary the week", a model keeps
// landing on the same handful of dishes, so the spread is decided here: each
// dinner gets its own cuisine and style of dish, picked at random, and the
// model writes a recipe for it. Repeated proteins are checked after the fact.

/** Styles of dish. `grain` ones are built on bread, rice, pasta, or tortillas. */
const FORMATS = {
  tacos: { label: "tacos, burritos, or wraps", grain: true },
  bowl: { label: "a rice or grain bowl", grain: true },
  noodles: { label: "a noodle dish", grain: true },
  pasta: { label: "a pasta dish", grain: true },
  sandwich: { label: "sandwiches, burgers, or flatbreads", grain: true },
  "stir-fry": { label: "a stir-fry", grain: false },
  soup: { label: "a soup or stew", grain: false },
  curry: { label: "a curry or braise", grain: false },
  "sheet-pan": { label: "a sheet-pan dinner", grain: false },
  skillet: { label: "a one-skillet dinner", grain: false },
  salad: { label: "a hearty dinner salad", grain: false },
  bake: { label: "a casserole or bake", grain: false },
} as const;

type Format = keyof typeof FORMATS;

/** Cuisines a home cook can shop for at a regular US supermarket, with the styles of dish they suit. */
const CUISINES: { name: string; formats: Format[] }[] = [
  { name: "Mexican", formats: ["tacos", "bowl", "soup", "skillet", "sheet-pan", "bake"] },
  { name: "Tex-Mex", formats: ["tacos", "skillet", "bake", "soup", "salad"] },
  { name: "Italian", formats: ["pasta", "soup", "bake", "skillet", "sheet-pan"] },
  { name: "Greek", formats: ["sandwich", "bowl", "salad", "sheet-pan", "bake"] },
  { name: "Middle Eastern", formats: ["sandwich", "bowl", "salad", "sheet-pan", "soup"] },
  { name: "Moroccan", formats: ["curry", "soup", "sheet-pan", "bowl"] },
  { name: "Indian", formats: ["curry", "bowl", "soup", "sheet-pan", "sandwich"] },
  { name: "Thai", formats: ["curry", "stir-fry", "noodles", "soup", "salad"] },
  { name: "Vietnamese", formats: ["noodles", "bowl", "sandwich", "salad", "soup"] },
  { name: "Chinese", formats: ["stir-fry", "noodles", "bowl", "soup", "skillet"] },
  { name: "Japanese", formats: ["bowl", "noodles", "stir-fry", "soup", "sheet-pan"] },
  { name: "Korean", formats: ["bowl", "stir-fry", "noodles", "soup", "tacos"] },
  { name: "Southern US", formats: ["skillet", "bake", "soup", "sheet-pan", "sandwich"] },
  { name: "Cajun", formats: ["skillet", "soup", "pasta", "sheet-pan", "bowl"] },
  { name: "Classic American", formats: ["sandwich", "bake", "sheet-pan", "skillet", "soup"] },
  { name: "French bistro", formats: ["skillet", "soup", "curry", "sheet-pan", "salad"] },
  { name: "Spanish", formats: ["skillet", "soup", "sheet-pan", "salad"] },
  { name: "Caribbean", formats: ["bowl", "curry", "sheet-pan", "tacos", "soup"] },
];

/** Diets that rule out dinners built on grains. */
const NO_GRAIN_DIETS: DietaryRestriction[] = ["keto", "low-carb", "paleo"];

export type DinnerTheme = { cuisine: string; format: string };

function shuffle<T>(items: T[], random: () => number) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * A theme for each of `count` dinners: a different cuisine and a different
 * style of dish each while there are enough, skipping grain-based styles for
 * low-carb diets.
 */
export function pickDinnerThemes(
  count: number,
  dietaryRestrictions: readonly DietaryRestriction[],
  random: () => number = Math.random,
): DinnerTheme[] {
  const noGrain = dietaryRestrictions.some((diet) => NO_GRAIN_DIETS.includes(diet));
  const formatsFor = (cuisine: (typeof CUISINES)[number]) =>
    cuisine.formats.filter((format) => !(noGrain && FORMATS[format].grain));
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];

  const themes: DinnerTheme[] = [];
  const used = new Set<Format>();
  const skipped: typeof CUISINES = [];
  const cuisines = shuffle(CUISINES, random);
  for (const cuisine of cuisines) {
    if (themes.length === count) break;
    const fresh = formatsFor(cuisine).filter((format) => !used.has(format));
    // Every style this cuisine suits is taken; another cuisine can fill the slot.
    if (!fresh.length) {
      skipped.push(cuisine);
      continue;
    }
    const format = pick(fresh);
    used.add(format);
    themes.push({ cuisine: cuisine.name, format: FORMATS[format].label });
  }
  // Out of styles: repeat a style, then a cuisine.
  const rest = [...skipped, ...cuisines];
  for (let i = 0; themes.length < count; i++) {
    const cuisine = rest[i % rest.length];
    themes.push({ cuisine: cuisine.name, format: FORMATS[pick(formatsFor(cuisine))].label });
  }
  return themes;
}

/** What the model reports as each dinner's main protein. */
export const PROTEINS = [
  "chicken",
  "turkey",
  "beef",
  "pork",
  "lamb",
  "fish",
  "shellfish",
  "eggs",
  "tofu",
  "beans or lentils",
  "cheese",
  "other",
] as const;

export type Protein = (typeof PROTEINS)[number];

/** A protein can carry two dinners a week, like chicken in tacos and later in fried rice. */
export const MAX_DINNERS_PER_PROTEIN = 2;

/**
 * Splits dinners into ones that keep each protein to MAX_DINNERS_PER_PROTEIN
 * across the week and ones that would go over, counting `kept` dinners first.
 * "other" covers too many different foods to limit.
 */
export function splitRepeatedProteins<T extends { mainProtein: Protein }>(
  meals: T[],
  kept: { mainProtein: Protein }[] = [],
) {
  const counts = new Map<Protein, number>();
  const count = (protein: Protein) => counts.set(protein, (counts.get(protein) ?? 0) + 1);
  kept.forEach((meal) => count(meal.mainProtein));

  const varied: T[] = [];
  const repeated: T[] = [];
  for (const meal of meals) {
    const protein = meal.mainProtein;
    if (protein !== "other" && (counts.get(protein) ?? 0) >= MAX_DINNERS_PER_PROTEIN) {
      repeated.push(meal);
    } else {
      varied.push(meal);
      count(protein);
    }
  }
  return { varied, repeated };
}

/** Proteins that have already carried as many dinners as they can this week. */
export function usedUpProteins(meals: { mainProtein: Protein }[]) {
  return PROTEINS.filter(
    (protein) =>
      protein !== "other" &&
      meals.filter((meal) => meal.mainProtein === protein).length >= MAX_DINNERS_PER_PROTEIN,
  );
}
