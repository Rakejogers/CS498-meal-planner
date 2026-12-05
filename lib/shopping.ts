import {
  combineGroceries,
  convertQuantity,
  type GroceryAmount,
  type GroceryItem,
} from "@/lib/groceries";
import type { Meal, Unit } from "@/lib/meal-plan";
import { pantryKey, type PantryItem, type PantryState } from "@/lib/pantry";
import { parsePackageSize } from "@/lib/restock";

// What actually needs buying this week: the grocery list minus what's in the
// pantry. Pure functions, so the subtraction is unit-tested. Pantry amounts are
// approximate, so anything the pantry can't vouch for goes to the user to check
// instead of silently dropping off the list.

export type ShoppingStatus =
  /** Nothing usable in the pantry: buy all of it. */
  | "buy"
  /** Some in the pantry, but not enough: buy the rest. */
  | "partial"
  /** The pantry covers it: nothing to buy. */
  | "have"
  /** In the pantry, but we can't tell if there's enough (unsure, or measured differently). */
  | "check";

export type ShoppingItem = GroceryItem & {
  status: ShoppingStatus;
  /** What to buy after the pantry. Empty when the pantry covers it. */
  toBuy: GroceryAmount[];
  /** The pantry item that matched, if any. */
  pantry: { quantity: number; unit: Unit; state: PantryState } | null;
};

// Counted things are bought whole: short half an onion means one more onion.
const WHOLE_UNITS = new Set<Unit>(["each", "can", "bunch", "clove", "slice"]);
// Pantry amounts are guesses; being 2% short isn't worth a trip.
const TOLERANCE = 0.98;

const round = (quantity: number) => Math.round(quantity * 100) / 100;

/** Compares one grocery item with what the pantry has. */
function checkItem(item: GroceryItem, stock: PantryItem | undefined): ShoppingItem {
  const pantry = stock ? { quantity: stock.quantity, unit: stock.unit, state: stock.state } : null;
  if (!stock || stock.state === "out" || stock.quantity <= 0) {
    return { ...item, status: "buy", toBuy: item.amounts, pantry };
  }
  if (stock.state === "unsure") return { ...item, status: "check", toBuy: item.amounts, pantry };

  let left = stock.quantity;
  let compared = false;
  const toBuy: GroceryAmount[] = [];
  for (const amount of item.amounts) {
    const needed = convertQuantity(amount.quantity, amount.unit, stock.unit);
    if (needed == null) {
      toBuy.push(amount);
      continue;
    }
    compared = true;
    if (left >= needed * TOLERANCE) {
      left = Math.max(0, left - needed);
      continue;
    }
    let short = convertQuantity(needed - left, stock.unit, amount.unit)!;
    if (WHOLE_UNITS.has(amount.unit)) short = Math.ceil(short - 1e-9);
    left = 0;
    toBuy.push({ quantity: round(short), unit: amount.unit });
  }

  // "2 chicken thighs" in the pantry says nothing about "1.5 lb" in a recipe.
  if (!compared) return { ...item, status: "check", toBuy: item.amounts, pantry };
  if (toBuy.length === 0) return { ...item, status: "have", toBuy, pantry };
  return { ...item, status: "partial", toBuy, pantry };
}

/**
 * The week's grocery list checked against the pantry. Dinners already made
 * are left out: their groceries were bought and the pantry already counted
 * them down. Each item keeps its place-in-the-week numbers from every dinner.
 */
export function weekShopping(
  meals: readonly (Pick<Meal, "ingredients"> & { cookedAt?: string | null })[],
  pantry: readonly PantryItem[],
): ShoppingItem[] {
  // Made dinners stay in place (with nothing left to buy) so the numbers line up.
  const items = combineGroceries(meals.map((meal) => (meal.cookedAt ? { ingredients: [] } : meal)));
  const byKey = new Map(pantry.map((item) => [pantryKey(item.name), item]));
  return items.map((item) => checkItem(item, byKey.get(pantryKey(item.name))));
}

/** Whether an item goes on the list without the user asking for it. */
export const needsBuying = (item: ShoppingItem) =>
  item.status === "buy" || item.status === "partial";

/**
 * How much to buy: what the pantry is short, or the whole recipe amount when
 * the user adds an item the pantry covers or couldn't vouch for.
 */
export const amountToBuy = (item: ShoppingItem) =>
  item.toBuy.length > 0 ? item.toBuy : item.amounts;

/** The most packages one cart line asks for, so a bad size read can't fill a cart. */
const MAX_PACKAGES = 6;

// Recipe units that name one store item: a can of beans, a bunch of cilantro.
const STORE_UNITS = new Set<Unit>(["can", "bunch"]);

/**
 * How many of a store package cover `needed`: enough packages when the size is
 * one we can read in the same kind of measure, one per can or bunch when the
 * recipe counts those, otherwise one.
 */
export function packagesNeeded(needed: readonly GroceryAmount[], packageSize: string | null) {
  const pack = parsePackageSize(packageSize);
  const cap = (count: number) => Math.min(MAX_PACKAGES, Math.max(1, Math.ceil(count - 0.02)));
  for (const amount of needed) {
    const inPackUnit = pack && convertQuantity(amount.quantity, amount.unit, pack.unit);
    if (pack && inPackUnit != null) return cap(inPackUnit / pack.quantity);
    // A "15 oz" can of beans is one can; a "4 ct" multipack is four.
    if (STORE_UNITS.has(amount.unit)) {
      return cap(pack?.unit === "each" ? amount.quantity / pack.quantity : amount.quantity);
    }
  }
  return 1;
}
