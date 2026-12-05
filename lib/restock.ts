import { z } from "zod";
import { convertQuantity, type GroceryAmount } from "@/lib/groceries";
import { AISLES, UNITS, type Aisle, type Unit } from "@/lib/meal-plan";
import type { PantryDetails, PantryItem } from "@/lib/pantry";
import { normalizeFood } from "@/lib/preferences";

// Restocking the pantry in bulk: groceries that came home, a kitchen described
// in a sentence, or a photo of the fridge. Pure functions, so the amount math
// is unit-tested; lib/data.ts#stockPantry saves the result.

/** One food coming into the pantry, before it's merged with what's already there. */
export const stockItemSchema = z.object({
  name: z
    .string()
    .max(60)
    .transform(normalizeFood)
    .refine((name) => name.length > 0),
  quantity: z.number().positive().max(9999),
  unit: z.enum(UNITS),
  aisle: z.enum(AISLES).catch("other"),
  /** Only a photo or description can say an item is nearly gone. */
  state: z.enum(["have", "low"]).catch("have"),
});

export type StockItem = z.infer<typeof stockItemSchema>;

/** What a grocery trip bought, as saved on the trip. */
export const tripItemSchema = stockItemSchema.omit({ state: true }).extend({
  /** The store product, e.g. "Kroger Large Eggs · 12 ct", when it came from a cart. */
  product: z.string().max(200).nullable().catch(null),
});

export type TripItem = z.infer<typeof tripItemSchema>;

/** Reads a saved list, dropping entries that no longer parse instead of failing the page. */
export function parseItems<T>(schema: z.ZodType<T>, value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const parsed = schema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

// Package units Kroger writes that aren't recipe units, as an amount in one.
const PACKAGE_UNITS: Record<string, { unit: Unit; factor: number }> = {
  oz: { unit: "oz", factor: 1 },
  lb: { unit: "lb", factor: 1 },
  lbs: { unit: "lb", factor: 1 },
  g: { unit: "g", factor: 1 },
  kg: { unit: "kg", factor: 1 },
  ml: { unit: "ml", factor: 1 },
  l: { unit: "l", factor: 1 },
  ltr: { unit: "l", factor: 1 },
  "fl oz": { unit: "ml", factor: 29.5735295625 },
  gal: { unit: "l", factor: 3.785411784 },
  qt: { unit: "ml", factor: 946.352946 },
  pt: { unit: "ml", factor: 473.176473 },
  ct: { unit: "each", factor: 1 },
  count: { unit: "each", factor: 1 },
  each: { unit: "each", factor: 1 },
  ea: { unit: "each", factor: 1 },
};

const SIZE_PATTERN =
  /^\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*(fl\.?\s*oz|oz|lbs?|g|kg|ml|ltr|l|gal|qt|pt|ct|count|each|ea)\b/i;

const round = (quantity: number) => Math.round(quantity * 100) / 100;

/**
 * A store package size ("16 oz", "1/2 gal", "64 fl oz", "12 ct") as a recipe
 * amount, or null when it isn't a plain size we can read.
 */
export function parsePackageSize(size: string | null): GroceryAmount | null {
  const match = size?.match(SIZE_PATTERN);
  if (!match) return null;
  const [whole, over] = match[1].split("/").map(Number);
  const number = over ? whole / over : whole;
  const key = match[2]
    .toLowerCase()
    .replace(/\.?\s+/, " ")
    .replace("fl.", "fl");
  const unit = PACKAGE_UNITS[key];
  if (!unit || !(number > 0)) return null;
  return { quantity: round(number * unit.factor), unit: unit.unit };
}

// Counted things come home whole: half a lemon on the list is one lemon bought.
const WHOLE_UNITS = new Set<Unit>(["each", "can", "bunch", "clove", "slice"]);

/**
 * How much of a grocery item comes home. Recipes rarely use a whole package,
 * so when the store's package measures the same kind of thing as the recipe
 * amount, the pantry gets the whole package and the leftover is there for next
 * week. Otherwise it's the amount the recipes need.
 */
export function purchasedAmount(
  needed: readonly GroceryAmount[],
  packageSize: string | null,
  /** How many of that package were bought. */
  packages = 1,
): GroceryAmount {
  const [first] = needed;
  const pack = parsePackageSize(packageSize);
  const same = pack && needed.find((amount) => convertQuantity(1, pack.unit, amount.unit) != null);
  const amount = same ?? first;
  let quantity = amount.quantity;
  if (pack && same) {
    quantity = Math.max(quantity, convertQuantity(pack.quantity * packages, pack.unit, same.unit)!);
  }
  if (WHOLE_UNITS.has(amount.unit)) quantity = Math.ceil(quantity - 1e-9);
  return { quantity: round(quantity), unit: amount.unit };
}

export type PantryWrite = PantryDetails;

type MergeOptions =
  /** Groceries that came home: added to what's there, bought today. */
  | { mode: "add"; today: string }
  /** What someone says or shows they have now: replaces the amount. */
  | { mode: "set" };

const MAX_QUANTITY = 9999;

/**
 * The pantry rows to write for `incoming`, merged with the user's `existing`
 * items by normalized name. Adding converts into the existing item's unit when
 * it can (weight to weight, volume to volume); an item that was out, or in a
 * unit that can't convert, starts over at the new amount.
 */
export function mergeIntoPantry(
  existing: readonly PantryItem[],
  incoming: readonly (Omit<StockItem, "state"> & { state?: StockItem["state"] })[],
  options: MergeOptions,
): PantryWrite[] {
  const byName = new Map(existing.map((item) => [normalizeFood(item.name), item]));
  const writes = new Map<string, PantryWrite>();

  for (const next of incoming) {
    const name = normalizeFood(next.name);
    if (!name) continue;
    // A name listed twice adds up, as if the first had already been written.
    const current = writes.get(name) ?? byName.get(name);
    const aisle: Aisle =
      next.aisle === "other" && current?.aisle ? current.aisle : (next.aisle ?? "other");

    let write: PantryWrite;
    if (options.mode === "add") {
      const onHand = current && current.state !== "out" && current.quantity > 0;
      const converted = onHand ? convertQuantity(next.quantity, next.unit, current.unit) : null;
      write = {
        name: current?.name ?? name,
        state: "have",
        quantity: converted != null ? current!.quantity + converted : next.quantity,
        unit: converted != null ? current!.unit : next.unit,
        aisle,
        boughtOn: options.today,
        // A new package: the old opened and use-by dates no longer apply.
        openedOn: null,
        expiresOn: null,
      };
    } else {
      write = {
        name: current?.name ?? name,
        state: next.state ?? "have",
        quantity: next.quantity,
        unit: next.unit,
        aisle,
        boughtOn: current?.boughtOn ?? null,
        openedOn: current?.openedOn ?? null,
        expiresOn: current?.expiresOn ?? null,
      };
    }
    write.quantity = Math.min(MAX_QUANTITY, round(write.quantity));
    writes.set(name, write);
  }
  return [...writes.values()];
}

/** Photos one read takes, so the upload stays small. */
export const MAX_PHOTOS = 3;

/** Most foods saved at once from a photo, description, or staples. */
const MAX_DRAFT_ITEMS = 120;

/**
 * The reviewed foods a form sends as JSON in its "pantry" field: an empty list
 * when there's none, null when it isn't a valid list.
 */
export function parsePantryDraft(formData: FormData): StockItem[] | null {
  const raw = formData.get("pantry");
  if (raw == null || raw === "") return [];
  try {
    const parsed = z
      .array(stockItemSchema)
      .max(MAX_DRAFT_ITEMS)
      .safeParse(JSON.parse(String(raw)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Foods most kitchens keep, to tap instead of type. Amounts are a typical
 * package, in the units recipes use, so cooking can count them down.
 */
export const KITCHEN_STAPLES: StockItem[] = [
  { name: "salt", quantity: 3, unit: "cup", aisle: "spices", state: "have" },
  { name: "black pepper", quantity: 0.5, unit: "cup", aisle: "spices", state: "have" },
  { name: "olive oil", quantity: 2, unit: "cup", aisle: "pantry", state: "have" },
  { name: "vegetable oil", quantity: 4, unit: "cup", aisle: "pantry", state: "have" },
  { name: "butter", quantity: 32, unit: "tbsp", aisle: "dairy-eggs", state: "have" },
  { name: "eggs", quantity: 12, unit: "each", aisle: "dairy-eggs", state: "have" },
  { name: "milk", quantity: 8, unit: "cup", aisle: "dairy-eggs", state: "have" },
  { name: "garlic", quantity: 10, unit: "clove", aisle: "produce", state: "have" },
  { name: "yellow onion", quantity: 3, unit: "each", aisle: "produce", state: "have" },
  { name: "rice", quantity: 5, unit: "cup", aisle: "pantry", state: "have" },
  { name: "pasta", quantity: 1, unit: "lb", aisle: "pantry", state: "have" },
  { name: "all-purpose flour", quantity: 18, unit: "cup", aisle: "pantry", state: "have" },
  { name: "sugar", quantity: 9, unit: "cup", aisle: "pantry", state: "have" },
  { name: "chicken broth", quantity: 4, unit: "cup", aisle: "pantry", state: "have" },
  { name: "soy sauce", quantity: 1, unit: "cup", aisle: "pantry", state: "have" },
  { name: "diced tomatoes", quantity: 2, unit: "can", aisle: "pantry", state: "have" },
  { name: "garlic powder", quantity: 0.25, unit: "cup", aisle: "spices", state: "have" },
  { name: "ground cumin", quantity: 0.25, unit: "cup", aisle: "spices", state: "have" },
];
