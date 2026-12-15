import type { Adventurousness, DietaryRestriction } from "@/lib/preferences";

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

/**
 * Cuisines a home cook can shop for at a regular US supermarket, with the
 * styles of dish they suit. `familiar` ones are what most US households
 * already cook, which cautious eaters see more of.
 */
const CUISINES: { name: string; familiar: boolean; formats: Format[] }[] = [
  {
    name: "Mexican",
    familiar: true,
    formats: ["tacos", "bowl", "soup", "skillet", "sheet-pan", "bake"],
  },
  { name: "Tex-Mex", familiar: true, formats: ["tacos", "skillet", "bake", "soup", "salad"] },
  { name: "Italian", familiar: true, formats: ["pasta", "soup", "bake", "skillet", "sheet-pan"] },
  { name: "Greek", familiar: true, formats: ["sandwich", "bowl", "salad", "sheet-pan", "bake"] },
  {
    name: "Middle Eastern",
    familiar: false,
    formats: ["sandwich", "bowl", "salad", "sheet-pan", "soup"],
  },
  { name: "Moroccan", familiar: false, formats: ["curry", "soup", "sheet-pan", "bowl"] },
  {
    name: "Indian",
    familiar: false,
    formats: ["curry", "bowl", "soup", "sheet-pan", "sandwich"],
  },
  { name: "Thai", familiar: false, formats: ["curry", "stir-fry", "noodles", "soup", "salad"] },
  {
    name: "Vietnamese",
    familiar: false,
    formats: ["noodles", "bowl", "sandwich", "salad", "soup"],
  },
  {
    name: "Chinese",
    familiar: true,
    formats: ["stir-fry", "noodles", "bowl", "soup", "skillet"],
  },
  {
    name: "Japanese",
    familiar: true,
    formats: ["bowl", "noodles", "stir-fry", "soup", "sheet-pan"],
  },
  { name: "Korean", familiar: false, formats: ["bowl", "stir-fry", "noodles", "soup", "tacos"] },
  {
    name: "Southern US",
    familiar: true,
    formats: ["skillet", "bake", "soup", "sheet-pan", "sandwich"],
  },
  { name: "Cajun", familiar: false, formats: ["skillet", "soup", "pasta", "sheet-pan", "bowl"] },
  {
    name: "Classic American",
    familiar: true,
    formats: ["sandwich", "bake", "sheet-pan", "skillet", "soup"],
  },
  {
    name: "French bistro",
    familiar: false,
    formats: ["skillet", "soup", "curry", "sheet-pan", "salad"],
  },
  { name: "Spanish", familiar: false, formats: ["skillet", "soup", "sheet-pan", "salad"] },
  {
    name: "Caribbean",
    familiar: false,
    formats: ["bowl", "curry", "sheet-pan", "tacos", "soup"],
  },
];

/** Every cuisine a plan can draw from, for picking favorites. */
export const CUISINE_NAMES = CUISINES.map((cuisine) => cuisine.name);

/** Diets that rule out dinners built on grains. */
const NO_GRAIN_DIETS: DietaryRestriction[] = ["keto", "low-carb", "paleo"];

/** A cuisine and style to cook in, or a loved dinner to bring back. */
export type DinnerTheme =
  { cuisine: string; format: string } | { favorite: string; cuisine: string | null };

export type ThemeOptions = {
  dietaryRestrictions: readonly DietaryRestriction[];
  /** Cuisines the user loves, which come up more often. */
  favoriteCuisines?: readonly string[];
  /** Cuisines from recent weeks or the rest of this week, which come up less. */
  recentCuisines?: readonly (string | null)[];
  adventurousness?: Adventurousness;
  /** Loved dinners that haven't been planned lately. One comes back in a week of three or more. */
  favorites?: readonly { title: string; cuisine: string | null }[];
  random?: () => number;
};

// How much more or less often a cuisine comes up. Weights scale each other, so
// a loved cuisine planned last week still comes up about as often as any other.
const FAVORITE_WEIGHT = 4;
const RECENT_WEIGHT = 0.25;
const ADVENTUROUSNESS_WEIGHT: Record<Adventurousness, { familiar: number; other: number }> = {
  classic: { familiar: 1, other: 0.2 },
  balanced: { familiar: 1, other: 1 },
  adventurous: { familiar: 0.5, other: 1.5 },
};

/** The fewest dinners in a week that bring back a loved one, so a short week stays mostly new. */
const MIN_DINNERS_FOR_FAVORITE = 3;

/**
 * Orders items at random, each weighted by `weight`: heavier items tend to
 * come first, but any item with a weight can land anywhere (Efraimidis and
 * Spirakis's weighted sampling).
 */
export function weightedShuffle<T>(items: T[], weight: (item: T) => number, random: () => number) {
  return items
    .map((item) => ({ item, key: random() ** (1 / weight(item)) }))
    .sort((a, b) => b.key - a.key)
    .map(({ item }) => item);
}

/**
 * A theme for each of `count` dinners: a different cuisine and a different
 * style of dish each while there are enough, skipping grain-based styles for
 * low-carb diets. Favorite cuisines come up more, recent ones less, and less
 * familiar ones depending on how adventurous the user is. In a week of three
 * or more, one dinner may be a loved one coming back.
 */
export function pickDinnerThemes(
  count: number,
  {
    dietaryRestrictions,
    favoriteCuisines = [],
    recentCuisines = [],
    adventurousness = "balanced",
    favorites = [],
    random = Math.random,
  }: ThemeOptions,
): DinnerTheme[] {
  const noGrain = dietaryRestrictions.some((diet) => NO_GRAIN_DIETS.includes(diet));
  const formatsFor = (cuisine: (typeof CUISINES)[number]) =>
    cuisine.formats.filter((format) => !(noGrain && FORMATS[format].grain));
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];

  const favorite =
    favorites.length && count >= MIN_DINNERS_FOR_FAVORITE ? pick(favorites) : undefined;
  const newCount = favorite ? count - 1 : count;

  const weight = (cuisine: (typeof CUISINES)[number]) =>
    (favoriteCuisines.includes(cuisine.name) ? FAVORITE_WEIGHT : 1) *
    (recentCuisines.includes(cuisine.name) ? RECENT_WEIGHT : 1) *
    ADVENTUROUSNESS_WEIGHT[adventurousness][cuisine.familiar ? "familiar" : "other"];
  // The returning favorite already covers its cuisine.
  const cuisines = weightedShuffle(
    CUISINES.filter((cuisine) => cuisine.name !== favorite?.cuisine),
    weight,
    random,
  );

  const themes: DinnerTheme[] = [];
  const used = new Set<Format>();
  const skipped: typeof CUISINES = [];
  for (const cuisine of cuisines) {
    if (themes.length === newCount) break;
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
  for (let i = 0; themes.length < newCount; i++) {
    const cuisine = rest[i % rest.length];
    themes.push({ cuisine: cuisine.name, format: FORMATS[pick(formatsFor(cuisine))].label });
  }

  if (favorite) {
    const at = Math.floor(random() * count);
    themes.splice(at, 0, { favorite: favorite.title, cuisine: favorite.cuisine });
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
