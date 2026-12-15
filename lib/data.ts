import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import {
  addDays,
  AISLES,
  currentWeekStart,
  savedIngredientsSchema,
  UNITS,
  type Meal,
  type MealTags,
} from "@/lib/meal-plan";
import type { DraftMeal } from "@/lib/meal-prep";
import {
  pantryStateSchema,
  remainingPantry,
  type PantryDetails,
  type PantryItem,
} from "@/lib/pantry";
import { MAX_MEALS_PER_WEEK, type Household } from "@/lib/household";
import { parseItems, tripItemSchema, type PantryWrite } from "@/lib/restock";
import type { KrogerStore } from "@/lib/kroger/stores";
import { googleAvatarUrl } from "@/lib/auth";
import {
  adventurousnessSchema,
  knownCuisines,
  knownRestrictions,
  normalizeFood,
  weeknightMinutesSchema,
  type FoodPreferences,
} from "@/lib/preferences";
import {
  MEAL_RATINGS,
  swapReasonSchema,
  type MealFeedback,
  type MealRating,
  type SwapReason,
} from "@/lib/meal-feedback";
import { PROTEINS, type Protein } from "@/lib/meal-variety";
import { createClient } from "@/lib/supabase/server";
import {
  cookbookMixSchema,
  perDinner,
  RECIPE_SOURCES,
  type CookbookMix,
  type Recipe,
  type RecipeSource,
} from "@/lib/cookbook";

// Data access layer: every server-side read of user data goes through here, so
// the auth check can't be forgotten. Writes shared by more than one route live
// here too. Wrap loaders in `cache` so a layout and a
// page asking for the same thing share one request.

/** The signed-in user's verified JWT claims, or null. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ?? null;
});

/** The signed-in user's claims. Sends signed-out visitors to /login. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** The signed-in user's profile. */
export const getProfile = cache(async () => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "display_name, onboarded_at, household_size, meals_per_week, cooking_days, cookbook_mix, kroger_location_id, kroger_store_name, kroger_store_address",
    )
    .eq("id", user.sub)
    .maybeSingle();

  if (error) throw new Error(error.message);

  // A valid session for a user that no longer exists (e.g. after `db:reset`).
  if (!data) redirect("/auth/signout");

  return {
    email: user.email ?? "",
    displayName: data.display_name,
    /** Their Google profile photo, if they signed in with Google. */
    avatarUrl: googleAvatarUrl(user.user_metadata),
    /** False until the user finishes (or skips) first-time setup. */
    onboarded: data.onboarded_at !== null,
    /** How many people they cook for: the default serving count for recipes. */
    householdSize: data.household_size,
    /** How many dinners to plan each week. */
    mealsPerWeek: data.meals_per_week,
    /** How many of those dinners they want to cook. The rest are leftovers. */
    cookingDays: data.cooking_days,
    /** How much of a week their saved recipes fill on their own. */
    cookbookMix: cookbookMixSchema.parse(data.cookbook_mix),
    /** The Kroger store they shop at, or null until they choose one. */
    krogerStore:
      data.kroger_location_id && data.kroger_store_name && data.kroger_store_address
        ? ({
            locationId: data.kroger_location_id,
            name: data.kroger_store_name,
            address: data.kroger_store_address,
          } satisfies KrogerStore)
        : null,
  };
});

export type Profile = Awaited<ReturnType<typeof getProfile>>;

/**
 * What the signed-in user likes, dislikes, and can't eat. Empty lists until
 * they save some. Meal planning should read preferences from here.
 */
export const getFoodPreferences = cache(async (): Promise<FoodPreferences> => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("food_preferences")
    .select(
      "dietary_restrictions, cannot_eat, dislikes, likes, cuisines, adventurousness, weeknight_minutes",
    )
    .eq("user_id", user.sub)
    .maybeSingle();

  if (error) throw new Error(error.message);

  return {
    dietaryRestrictions: knownRestrictions(data?.dietary_restrictions ?? []),
    cannotEat: data?.cannot_eat ?? [],
    dislikes: data?.dislikes ?? [],
    likes: data?.likes ?? [],
    cuisines: knownCuisines(data?.cuisines ?? []),
    // The database allows values the app may stop offering; those read as the default.
    adventurousness: adventurousnessSchema.parse(data?.adventurousness),
    weeknightMinutes: weeknightMinutesSchema.parse(data?.weeknight_minutes),
  };
});

/** Saves the signed-in user's food preferences, replacing what was there. */
export async function saveFoodPreferences(preferences: FoodPreferences) {
  const user = await requireUser();
  const supabase = await createClient();

  const { error } = await supabase.from("food_preferences").upsert({
    user_id: user.sub,
    dietary_restrictions: preferences.dietaryRestrictions,
    cannot_eat: preferences.cannotEat,
    dislikes: preferences.dislikes,
    likes: preferences.likes,
    cuisines: preferences.cuisines,
    adventurousness: preferences.adventurousness,
    weeknight_minutes: preferences.weeknightMinutes,
  });
  if (error) console.error("saveFoodPreferences failed:", error.message);

  return { ok: !error };
}

/** Saves how many people they cook for, how many dinners they want, and how many days they cook. */
export async function saveHousehold({ householdSize, mealsPerWeek, cookingDays }: Household) {
  const user = await requireUser();
  const supabase = await createClient();

  const { error } = await supabase
    .from("profiles")
    .update({
      household_size: householdSize,
      meals_per_week: mealsPerWeek,
      cooking_days: cookingDays,
    })
    .eq("id", user.sub);
  if (error) console.error("saveHousehold failed:", error.message);

  return { ok: !error };
}

/** The signed-in user's pantry items, for pantry-aware planning and recipes. */
export const getPantryItems = cache(async (): Promise<PantryItem[]> => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("pantry_items")
    .select("id, name, state, quantity, unit, aisle, bought_on, expires_on, opened_on")
    .eq("user_id", user.sub)
    .order("name");

  if (error) throw new Error(error.message);

  return (data ?? []).map(toPantryItem);
});

function toPantryItem(item: {
  id: string;
  name: string;
  state: string;
  quantity: number | string;
  unit: string;
  aisle: string;
  bought_on: string | null;
  expires_on: string | null;
  opened_on: string | null;
}): PantryItem {
  return {
    id: item.id,
    name: normalizeFood(item.name),
    state: pantryStateSchema.parse(item.state),
    // Zero once "I made this" uses the last of it.
    quantity: z.number().nonnegative().parse(Number(item.quantity)),
    unit: z.enum(UNITS).parse(item.unit),
    aisle: z.enum(AISLES).catch("other").parse(item.aisle),
    boughtOn: item.bought_on,
    expiresOn: item.expires_on,
    openedOn: item.opened_on,
  };
}

function pantryWriteError(error: { code?: string; message: string } | null) {
  if (!error) return null;
  console.error("pantry write failed:", error.message);
  return error.code === "23505" ? "duplicate" : "failed";
}

/** Adds one pantry item for the signed-in user. */
export async function addPantryItem(item: PantryDetails) {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("pantry_items")
    .insert({ user_id: user.sub, ...pantryFields(item) });
  return { ok: !error, reason: pantryWriteError(error) };
}

/** Replaces the signed-in user's pantry item, including a blank date. */
export async function updatePantryItem(id: string, item: PantryDetails) {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false, reason: "failed" as const };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pantry_items")
    .update(pantryFields(item))
    .eq("id", id)
    .eq("user_id", user.sub)
    .select("id");
  if (error || !data?.length) return { ok: false, reason: pantryWriteError(error) ?? "failed" };
  return { ok: true, reason: null };
}

/** Removes one pantry item owned by the signed-in user. */
export async function deletePantryItem(id: string) {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pantry_items")
    .delete()
    .eq("id", id)
    .eq("user_id", user.sub)
    .select("id");
  if (error) console.error("deletePantryItem failed:", error.message);
  return { ok: !error && Boolean(data?.length) };
}

/**
 * Marks one of the signed-in user's dinners as cooked and subtracts its
 * ingredient amounts from the pantry. A second click does not subtract again.
 */
export async function cookPlannedMeal(id: string) {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false };
  const meal = await getPlannedMeal(id);
  if (!meal || meal.cookedAt) return { ok: Boolean(meal) };

  const supabase = await createClient();
  const { data: claimed, error: claimError } = await supabase
    .from("planned_meals")
    .update({ cooked_at: new Date().toISOString() })
    .eq("id", meal.id)
    .is("cooked_at", null)
    .select("id");
  if (claimError || !claimed?.length) {
    if (claimError) console.error("cookPlannedMeal failed:", claimError.message);
    return { ok: !claimError };
  }

  const pantry = await getPantryItems();
  const remaining = remainingPantry(pantry, [meal]);
  for (const item of pantry) {
    const next = remaining.find((entry) => entry.name === item.name);
    if (!next || next.quantity === item.quantity) continue;
    const { error } = await supabase
      .from("pantry_items")
      .update({ quantity: next.quantity, state: next.quantity === 0 ? "out" : item.state })
      .eq("id", item.id)
      .eq("user_id", user.sub);
    if (error) console.error("cookPlannedMeal pantry update failed:", error.message);
  }
  return { ok: true };
}

function pantryFields(item: PantryDetails) {
  return {
    name: item.name,
    state: item.state,
    quantity: item.quantity,
    unit: item.unit,
    aisle: item.aisle,
    bought_on: item.boughtOn,
    expires_on: item.expiresOn,
    opened_on: item.openedOn,
  };
}

/**
 * Writes many pantry items at once, each merged into the item with the same
 * name (see mergeIntoPantry in lib/restock.ts). With `tripId`, also marks that
 * grocery trip stocked; "handled" means it already was, so nothing was added.
 */
export async function stockPantry(items: PantryWrite[], tripId?: string) {
  await requireUser();
  if (items.length === 0 && !tripId) return { ok: true, reason: null };
  const supabase = await createClient();
  const { error } = await supabase.rpc("stock_pantry", {
    p_items: items.map(pantryFields),
    p_trip_id: tripId,
  });
  if (!error) return { ok: true, reason: null };
  console.error("stockPantry failed:", error.message);
  return { ok: false, reason: error.code === "P0002" ? ("handled" as const) : ("failed" as const) };
}

// ---------------------------------------------------------------------------
// Grocery trips: what the user bought, until they confirm it came home.
// ---------------------------------------------------------------------------

const TRIP_COLUMNS = "id, meal_plan_id, source, items, status, created_at, settled_at";

function toGroceryTrip(trip: {
  id: string;
  meal_plan_id: string | null;
  source: string;
  items: unknown;
  status: string;
  created_at: string;
  settled_at: string | null;
}) {
  return {
    id: trip.id,
    planId: trip.meal_plan_id,
    source: trip.source === "kroger" ? ("kroger" as const) : ("store" as const),
    items: parseItems(tripItemSchema, trip.items),
    status: trip.status as "pending" | "stocked" | "dismissed",
    createdAt: trip.created_at,
    settledAt: trip.settled_at,
  };
}

export type GroceryTrip = ReturnType<typeof toGroceryTrip>;

/** The signed-in user's oldest grocery trip still waiting to be confirmed, or null. */
export const getPendingGroceryTrip = cache(async (): Promise<GroceryTrip | null> => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_trips")
    .select(TRIP_COLUMNS)
    .eq("user_id", user.sub)
    .eq("status", "pending")
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toGroceryTrip(data) : null;
});

/** The newest grocery trip for one of the signed-in user's plans, or null. */
export const getLatestGroceryTrip = cache(async (planId: string): Promise<GroceryTrip | null> => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_trips")
    .select(TRIP_COLUMNS)
    .eq("user_id", user.sub)
    .eq("meal_plan_id", planId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toGroceryTrip(data) : null;
});

/** One of the signed-in user's grocery trips, or null. */
export async function getGroceryTrip(id: string): Promise<GroceryTrip | null> {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_trips")
    .select(TRIP_COLUMNS)
    .eq("id", id)
    .eq("user_id", user.sub)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toGroceryTrip(data) : null;
}

/** Records groceries the signed-in user bought, waiting for them to confirm they arrived. */
export async function createGroceryTrip(trip: {
  planId: string | null;
  source: GroceryTrip["source"];
  items: GroceryTrip["items"];
}) {
  const user = await requireUser();
  if (trip.items.length === 0) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("grocery_trips").insert({
    user_id: user.sub,
    meal_plan_id: trip.planId,
    source: trip.source,
    items: trip.items,
  });
  if (error) console.error("createGroceryTrip failed:", error.message);
  return { ok: !error };
}

/** Marks a pending trip as not bought after all, so it stops asking. */
export async function dismissGroceryTrip(id: string) {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase
    .from("grocery_trips")
    .update({ status: "dismissed", settled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.sub)
    .eq("status", "pending");
  if (error) console.error("dismissGroceryTrip failed:", error.message);
  return { ok: !error };
}

const PLAN_COLUMNS =
  "id, week_start, planned_meals (id, title, summary, total_minutes, servings, ingredients, steps, cooked_at, nights, cuisine, main_protein, recipe_id)";

function toMealPlan(data: { id: string; week_start: string; planned_meals: PlannedMealRow[] }) {
  return {
    id: data.id,
    weekStart: data.week_start,
    meals: data.planned_meals.map(toPlannedMeal),
  };
}

/**
 * The plan the signed-in user is cooking from on `today` (YYYY-MM-DD), with its
 * meals in order: this week's if they have one, otherwise the next one coming
 * up. Null when they have nothing planned, so finished weeks drop off.
 */
export const getMealPlan = cache(async (today: string) => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("meal_plans")
    .select(PLAN_COLUMNS)
    .eq("user_id", user.sub)
    .gte("week_start", currentWeekStart(today))
    .order("week_start")
    .order("position", { referencedTable: "planned_meals" })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? toMealPlan(data) : null;
});

/** The signed-in user's plan for the week starting `weekStart`, or null if they have none. */
export const getWeekPlan = cache(async (weekStart: string) => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("meal_plans")
    .select(PLAN_COLUMNS)
    .eq("user_id", user.sub)
    .eq("week_start", weekStart)
    .order("position", { referencedTable: "planned_meals" })
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? toMealPlan(data) : null;
});

/** One of the signed-in user's plans by id, or null if there's no such plan or it isn't theirs. */
export const getMealPlanById = cache(async (id: string) => {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("meal_plans")
    .select(PLAN_COLUMNS)
    .eq("id", id)
    .eq("user_id", user.sub)
    .order("position", { referencedTable: "planned_meals" })
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? toMealPlan(data) : null;
});

/** The Mondays (YYYY-MM-DD) of every week the signed-in user has planned, oldest first. */
export const getPlannedWeeks = cache(async () => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("meal_plans")
    .select("week_start")
    .eq("user_id", user.sub)
    .order("week_start");

  if (error) throw new Error(error.message);
  return data.map((plan) => plan.week_start);
});

export type MealPlan = NonNullable<Awaited<ReturnType<typeof getMealPlan>>>;

/** How many past weeks of dinners a new plan steers away from. */
const RECENT_WEEKS = 3;
/** Cuisines repeat sooner than dishes: only last week's come up less. */
const RECENT_CUISINE_WEEKS = 1;

/**
 * The signed-in user's dinners from the last few weeks through any plan coming
 * up, so a new plan doesn't repeat them: their titles, newest week first, and
 * the cuisines from last week on.
 */
export const getRecentMeals = cache(async (today: string) => {
  const user = await requireUser();
  const supabase = await createClient();
  const thisWeek = currentWeekStart(today);

  const { data, error } = await supabase
    .from("planned_meals")
    .select("title, cuisine, meal_plans!inner (week_start, user_id)")
    .eq("meal_plans.user_id", user.sub)
    .gte("meal_plans.week_start", addDays(thisWeek, -7 * RECENT_WEEKS));

  if (error) throw new Error(error.message);
  const newestFirst = data.toSorted((a, b) =>
    b.meal_plans.week_start.localeCompare(a.meal_plans.week_start),
  );
  const cuisineSince = addDays(thisWeek, -7 * RECENT_CUISINE_WEEKS);
  return {
    titles: [...new Set(newestFirst.map((meal) => meal.title))],
    cuisines: [
      ...new Set(
        newestFirst
          .filter((meal) => meal.cuisine && meal.meal_plans.week_start >= cuisineSince)
          .map((meal) => meal.cuisine!),
      ),
    ],
  };
});

/** How much feedback goes into a plan, so the request stays short. */
const FEEDBACK_LIMIT = 12;
/** Swaps older than this no longer say much about what they want. */
const SWAP_MEMORY_DAYS = 30;

/**
 * What the signed-in user has told us about earlier dinners, newest first:
 * ones they loved, ones they didn't, and ones they recently swapped out.
 */
export const getMealFeedback = cache(async (): Promise<MealFeedback> => {
  const user = await requireUser();
  const supabase = await createClient();
  const since = new Date(Date.now() - SWAP_MEMORY_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [ratings, swaps] = await Promise.all([
    supabase
      .from("meal_ratings")
      .select("title, rating, cuisine")
      .eq("user_id", user.sub)
      .order("rated_at", { ascending: false })
      .limit(FEEDBACK_LIMIT * 2),
    supabase
      .from("meal_swaps")
      .select("title, reason")
      .eq("user_id", user.sub)
      .gte("swapped_at", since)
      .order("swapped_at", { ascending: false })
      .limit(FEEDBACK_LIMIT),
  ]);
  if (ratings.error) throw new Error(ratings.error.message);
  if (swaps.error) throw new Error(swaps.error.message);

  return {
    loved: ratings.data
      .filter((row) => row.rating === "loved")
      .slice(0, FEEDBACK_LIMIT)
      .map(({ title, cuisine }) => ({ title, cuisine })),
    disliked: ratings.data
      .filter((row) => row.rating === "disliked")
      .slice(0, FEEDBACK_LIMIT)
      .map((row) => row.title),
    swaps: swaps.data.flatMap(({ title, reason }) => {
      const parsed = swapReasonSchema.safeParse(reason);
      return parsed.success ? [{ title, reason: parsed.data }] : [];
    }),
  };
});

/** The signed-in user's ratings of these dinners, by title. Unrated ones are left out. */
export const getMealRatings = cache(async (titles: readonly string[]) => {
  const user = await requireUser();
  if (titles.length === 0) return new Map<string, MealRating>();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("meal_ratings")
    .select("title, rating")
    .eq("user_id", user.sub)
    .in("title", titles);

  if (error) throw new Error(error.message);
  return new Map(
    data.flatMap(({ title, rating }) =>
      (MEAL_RATINGS as readonly string[]).includes(rating)
        ? [[title, rating as MealRating] as const]
        : [],
    ),
  );
});

/**
 * Saves whether the signed-in user would make one of their dinners again, or
 * clears it. The rating follows the dinner's title into later weeks.
 */
export async function rateMeal(id: string, rating: MealRating | null) {
  const user = await requireUser();
  const meal = await getPlannedMeal(id);
  if (!meal) return { ok: false };
  const supabase = await createClient();

  const { error } = rating
    ? await supabase.from("meal_ratings").upsert({
        user_id: user.sub,
        title: meal.title,
        rating,
        cuisine: meal.cuisine,
        rated_at: new Date().toISOString(),
      })
    : await supabase.from("meal_ratings").delete().eq("user_id", user.sub).eq("title", meal.title);
  if (error) console.error("rateMeal failed:", error.message);
  return { ok: !error };
}

/** Records that the signed-in user swapped a dinner out, and why. */
export async function recordMealSwap(title: string, reason: SwapReason) {
  const user = await requireUser();
  const supabase = await createClient();

  const { error } = await supabase.from("meal_swaps").insert({ user_id: user.sub, title, reason });
  if (error) console.error("recordMealSwap failed:", error.message);
  return { ok: !error };
}

/**
 * One dinner from the signed-in user's plans, with its full recipe, its place
 * in the week, and the week it's for. Null when there's no such dinner or it
 * belongs to someone else.
 */
export const getPlannedMeal = cache(async (id: string) => {
  const user = await requireUser();
  // Postgres rejects ids that aren't UUIDs with an error, not an empty result.
  if (!z.guid().safeParse(id).success) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("planned_meals")
    .select(
      "id, position, title, summary, total_minutes, servings, ingredients, steps, cooked_at, nights, cuisine, main_protein, recipe_id, meal_plans!inner (week_start, user_id)",
    )
    .eq("id", id)
    .eq("meal_plans.user_id", user.sub)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  return {
    ...toPlannedMeal(data),
    /** Its place in the week (0 is the first), matching the dinner cards. */
    position: data.position,
    weekStart: data.meal_plans.week_start,
  };
});

type PlannedMealRow = {
  id: string;
  title: string;
  summary: string;
  total_minutes: number;
  servings: number;
  ingredients: unknown;
  steps: unknown;
  cooked_at: string | null;
  nights: number;
  cuisine: string | null;
  main_protein: string | null;
  recipe_id: string | null;
};

const isProtein = (value: string | null): value is Protein =>
  (PROTEINS as readonly (string | null)[]).includes(value);

function toPlannedMeal(meal: PlannedMealRow) {
  return {
    id: meal.id,
    title: meal.title,
    summary: meal.summary,
    totalMinutes: meal.total_minutes,
    servings: meal.servings,
    // JSON columns: checked against mealSchema before they're saved.
    ingredients: savedIngredientsSchema.parse(meal.ingredients),
    steps: meal.steps as string[],
    cookedAt: meal.cooked_at,
    nights: meal.nights,
    /** The cuisine it was planned under. Null for plans made before cuisines were saved. */
    cuisine: meal.cuisine,
    mainProtein: isProtein(meal.main_protein) ? meal.main_protein : null,
    /** The cookbook recipe it was planned from, or null. */
    recipeId: meal.recipe_id,
  };
}

/**
 * Saves the signed-in user's plan for a week, replacing any plan they already
 * have for it. All or nothing: if it fails, their earlier plan is still there.
 */
export async function saveMealPlan(
  weekStart: string,
  meals: (DraftMeal & Partial<MealTags> & { recipeId?: string | null })[],
) {
  await requireUser();
  const supabase = await createClient();

  const { error } = await supabase.rpc("save_meal_plan", {
    p_week_start: weekStart,
    p_meals: meals.map((meal) => ({
      title: meal.title,
      summary: meal.summary,
      total_minutes: meal.totalMinutes,
      servings: meal.servings,
      ingredients: meal.ingredients,
      steps: meal.steps,
      nights: meal.nights,
      cuisine: meal.cuisine ?? null,
      main_protein: meal.mainProtein ?? null,
      recipe_id: meal.recipeId ?? null,
    })),
  });
  if (error) console.error("saveMealPlan failed:", error.message);
  return { ok: !error };
}

/**
 * Replaces the recipe of one dinner the signed-in user hasn't made yet, keeping
 * its id, place, and nights. Pass amounts already scaled for those nights, and
 * the cookbook recipe it comes from, if any.
 */
export async function replacePlannedMeal(
  id: string,
  meal: Meal & Partial<MealTags> & { recipeId?: string | null },
) {
  await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false };
  const supabase = await createClient();

  // RLS limits this to meals in the user's own plans.
  const { data, error } = await supabase
    .from("planned_meals")
    .update({
      title: meal.title,
      summary: meal.summary,
      total_minutes: meal.totalMinutes,
      servings: meal.servings,
      ingredients: meal.ingredients,
      steps: meal.steps,
      cuisine: meal.cuisine ?? null,
      main_protein: meal.mainProtein ?? null,
      recipe_id: meal.recipeId ?? null,
    })
    .eq("id", id)
    .is("cooked_at", null)
    .select("id");
  if (error) console.error("replacePlannedMeal failed:", error.message);
  return { ok: !error && Boolean(data?.length) };
}

/**
 * Saves the Kroger store the signed-in user shops at. Pass a store from
 * `getStore` (lib/kroger/stores.ts), not one built from form input.
 */
export async function saveKrogerStore(store: KrogerStore) {
  const user = await requireUser();
  const supabase = await createClient();

  const { error } = await supabase
    .from("profiles")
    .update({
      kroger_location_id: store.locationId,
      kroger_store_name: store.name,
      kroger_store_address: store.address,
    })
    .eq("id", user.sub);
  if (error) console.error("saveKrogerStore failed:", error.message);
  return { ok: !error };
}

// ---------------------------------------------------------------------------
// Cookbook
// ---------------------------------------------------------------------------

const RECIPE_COLUMNS =
  "id, title, summary, total_minutes, servings, ingredients, steps, cuisine, main_protein, source, source_url, queued_for, rotate, created_at, planned_meals (cooked_at, meal_plans (week_start))";

type RecipeRow = {
  id: string;
  title: string;
  summary: string;
  total_minutes: number;
  servings: number;
  ingredients: unknown;
  steps: unknown;
  cuisine: string | null;
  main_protein: string | null;
  source: string;
  source_url: string | null;
  queued_for: string | null;
  rotate: boolean;
  created_at: string;
  planned_meals: { cooked_at: string | null; meal_plans: { week_start: string } | null }[];
};

function toRecipe(row: RecipeRow): Recipe {
  const weeks = row.planned_meals.flatMap((meal) => meal.meal_plans?.week_start ?? []).toSorted();
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    totalMinutes: row.total_minutes,
    servings: row.servings,
    // JSON columns: checked against mealSchema before they're saved.
    ingredients: savedIngredientsSchema.parse(row.ingredients),
    steps: row.steps as string[],
    cuisine: row.cuisine,
    mainProtein: isProtein(row.main_protein) ? row.main_protein : null,
    source: (RECIPE_SOURCES as readonly string[]).includes(row.source)
      ? (row.source as RecipeSource)
      : "plan",
    sourceUrl: row.source_url,
    queuedFor: row.queued_for,
    rotate: row.rotate,
    createdAt: row.created_at,
    lastPlanned: weeks.at(-1) ?? null,
    timesCooked: row.planned_meals.filter((meal) => meal.cooked_at !== null).length,
  };
}

/** The signed-in user's saved recipes, newest first, with when each was last planned. */
export const getRecipes = cache(async (): Promise<Recipe[]> => {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("recipes")
    .select(RECIPE_COLUMNS)
    .eq("user_id", user.sub)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data.map(toRecipe);
});

/** One of the signed-in user's recipes, or null if there's no such recipe or it isn't theirs. */
export const getRecipe = cache(async (id: string): Promise<Recipe | null> => {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("recipes")
    .select(RECIPE_COLUMNS)
    .eq("id", id)
    .eq("user_id", user.sub)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? toRecipe(data) : null;
});

export type RecipeDraft = Meal &
  Partial<MealTags> & { source: RecipeSource; sourceUrl?: string | null };

/**
 * Adds a recipe to the signed-in user's cookbook. One recipe per title, so
 * "duplicate" means they already have one by that name.
 */
export async function saveRecipe(recipe: RecipeDraft) {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("recipes")
    .insert({
      user_id: user.sub,
      title: recipe.title,
      summary: recipe.summary,
      total_minutes: recipe.totalMinutes,
      servings: recipe.servings,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      cuisine: recipe.cuisine ?? null,
      main_protein: recipe.mainProtein ?? null,
      source: recipe.source,
      source_url: recipe.sourceUrl ?? null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, reason: "duplicate" as const };
    console.error("saveRecipe failed:", error.message);
    return { ok: false, reason: null };
  }
  return { ok: true, id: data.id };
}

/**
 * Keeps one of the signed-in user's planned dinners in their cookbook, with
 * amounts for a single night, and links the dinner to it. A dinner already in
 * the cookbook by title links to that recipe instead.
 */
export async function saveMealToCookbook(mealId: string) {
  const user = await requireUser();
  const meal = await getPlannedMeal(mealId);
  if (!meal) return { ok: false };
  const supabase = await createClient();

  let recipeId = meal.recipeId;
  if (!recipeId) {
    const saved = await saveRecipe({ ...perDinner(meal, meal.nights), source: "plan" });
    if (saved.ok) {
      recipeId = saved.id!;
    } else if (saved.reason === "duplicate") {
      const { data } = await supabase
        .from("recipes")
        .select("id")
        .eq("user_id", user.sub)
        .eq("title", meal.title)
        .maybeSingle();
      recipeId = data?.id ?? null;
    }
  }
  if (!recipeId) return { ok: false };

  const { error } = await supabase
    .from("planned_meals")
    .update({ recipe_id: recipeId })
    .eq("id", meal.id);
  if (error) console.error("saveMealToCookbook link failed:", error.message);
  return { ok: true, id: recipeId };
}

/** Removes a recipe from the signed-in user's cookbook. Dinners planned from it stay. */
export async function deleteRecipe(id: string) {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false };
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("recipes")
    .delete()
    .eq("id", id)
    .eq("user_id", user.sub)
    .select("id");
  if (error) console.error("deleteRecipe failed:", error.message);
  return { ok: !error && Boolean(data?.length) };
}

/** Changes when one of the signed-in user's recipes is planned: a week asked for, or whether it comes back on its own. */
export async function updateRecipe(
  id: string,
  changes: { queuedFor?: string | null; rotate?: boolean },
) {
  const user = await requireUser();
  if (!z.guid().safeParse(id).success) return { ok: false };
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("recipes")
    .update({
      ...(changes.queuedFor !== undefined && { queued_for: changes.queuedFor }),
      ...(changes.rotate !== undefined && { rotate: changes.rotate }),
    })
    .eq("id", id)
    .eq("user_id", user.sub)
    .select("id");
  if (error) console.error("updateRecipe failed:", error.message);
  return { ok: !error && Boolean(data?.length) };
}

/**
 * Adds a dinner to the end of one of the signed-in user's plans. "full" means
 * the week already has as many dinners as it can hold.
 */
export async function addPlannedMeal(
  planId: string,
  meal: DraftMeal & Partial<MealTags> & { recipeId?: string | null },
) {
  await requireUser();
  const plan = await getMealPlanById(planId);
  if (!plan) return { ok: false, reason: null };
  if (plan.meals.length >= MAX_MEALS_PER_WEEK) return { ok: false, reason: "full" as const };
  const supabase = await createClient();

  // RLS limits this to the user's own plans and recipes.
  const { error } = await supabase.from("planned_meals").insert({
    meal_plan_id: plan.id,
    position: plan.meals.length,
    title: meal.title,
    summary: meal.summary,
    total_minutes: meal.totalMinutes,
    servings: meal.servings,
    ingredients: meal.ingredients,
    steps: meal.steps,
    nights: meal.nights,
    cuisine: meal.cuisine ?? null,
    main_protein: meal.mainProtein ?? null,
    recipe_id: meal.recipeId ?? null,
  });
  if (error) console.error("addPlannedMeal failed:", error.message);
  return { ok: !error, reason: null };
}

/** Saves how much of a week the signed-in user's recipes fill on their own. */
export async function saveCookbookMix(mix: CookbookMix) {
  const user = await requireUser();
  const supabase = await createClient();

  const { error } = await supabase
    .from("profiles")
    .update({ cookbook_mix: mix })
    .eq("id", user.sub);
  if (error) console.error("saveCookbookMix failed:", error.message);
  return { ok: !error };
}
