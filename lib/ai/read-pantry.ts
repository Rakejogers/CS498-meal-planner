import "server-only";
import { generateText, Output, type ModelMessage } from "ai";
import { z } from "zod";
import { AISLES, UNITS } from "@/lib/meal-plan";
import { parseItems, stockItemSchema, type StockItem } from "@/lib/restock";

// Turns what someone tells us or shows us about their kitchen into pantry
// items, through the Vercel AI Gateway. The model only reads; lib/restock.ts
// decides how the items merge into the pantry, and nothing here saves them.

/** Descriptions are plain extraction, so the fast model is plenty. */
const TEXT_MODEL = "anthropic/claude-haiku-5.5";
/** Photos need the stronger eye: cluttered shelves, half-hidden labels. */
const PHOTO_MODEL = "anthropic/claude-opus-5.5";

/** Most foods one read returns, so a packed fridge stays a usable list. */
export const MAX_READ_ITEMS = 60;

// No transforms: this schema is also sent to the model as the output format.
const readSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        quantity: z.number().positive().max(9999),
        unit: z.enum(UNITS),
        aisle: z.enum(AISLES),
        state: z.enum(["have", "low"]),
      }),
    )
    .max(MAX_READ_ITEMS),
});

const SYSTEM_PROMPT = `You turn what someone tells or shows you about their kitchen into a pantry list for a meal planner.

Which foods:
- List food and drink ingredients someone could cook with: produce, meat, dairy, eggs, bread, grains, pasta, canned goods, sauces, oils, spices, frozen foods.
- Skip anything that isn't food (cleaning supplies, containers, appliances) and cooked leftovers you can't name.
- One entry per food. Combine duplicates.

Names:
- Plain grocery names in lowercase, the way a recipe lists them: "eggs", "yellow onion", "chicken thighs", "olive oil", "cheddar cheese", "black beans".
- No brands, package words, or descriptions ("Kroger large grade A eggs" is "eggs").

Amounts:
- Estimate how much is there. A rough guess is fine; the person can fix it later.
- Units are one of: ${UNITS.join(", ")}. Use "each" for whole items like eggs, lemons, or onions, and "can" for canned goods.
- Turn packages into contents: a carton of eggs is 12 each, a gallon of milk is about 3.8 l, a stick of butter is 4 oz, a loaf of bread is about 20 slice, a bag of rice is about 2 lb, a box of pasta is 1 lb.
- If something is nearly gone or nearly empty, set state to "low"; otherwise "have".

Aisle is where a shopper finds it: produce (fresh fruit, vegetables, fresh herbs), meat-seafood, dairy-eggs (including cheese and butter), bakery (bread, tortillas, buns), pantry (grains, pasta, beans, canned goods, oils, vinegars, sauces, stock, baking supplies), spices (dried herbs, spices, salt, pepper), frozen, or other.`;

const PHOTO_INSTRUCTIONS = `These are photos of my kitchen: a fridge, freezer, pantry shelf, or counter. List the foods you can actually identify. Don't guess at things you can't see or read. If you can't make out any food, return an empty list.`;

/** Checked, normalized, and without repeats. */
function cleanItems(items: unknown): StockItem[] {
  const seen = new Set<string>();
  return parseItems(stockItemSchema, items).filter((item) => {
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

type Read = StockItem[] | null;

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
    return cleanItems(output.items);
  } catch (error) {
    console.error(`readPantry (${model}) failed:`, error instanceof Error ? error.message : error);
    return null;
  }
}

/** Foods in a description like "a dozen eggs, half a bag of rice". Null when the model failed. */
export async function readPantryText(text: string): Promise<Read> {
  if (process.env.PLAN_GENERATOR === "fake") return fakeTextRead(text);
  return read(TEXT_MODEL, [
    { role: "user", content: `Here's what I have in my kitchen:\n\n${text}` },
  ]);
}

export type KitchenPhoto = { data: Uint8Array; mediaType: string };

/** Foods visible in photos of a fridge, freezer, or shelf. Null when the model failed. */
export async function readPantryPhotos(photos: KitchenPhoto[]): Promise<Read> {
  if (process.env.PLAN_GENERATOR === "fake") return FAKE_PHOTO_ITEMS;
  return read(PHOTO_MODEL, [
    {
      role: "user",
      content: [
        ...photos.map((photo) => ({
          type: "file" as const,
          data: photo.data,
          mediaType: photo.mediaType,
        })),
        { type: "text" as const, text: PHOTO_INSTRUCTIONS },
      ],
    },
  ]);
}

// Stand-ins for the model when PLAN_GENERATOR=fake (Playwright), like
// lib/ai/fake-meals.ts: one item per comma- or line-separated food.
function fakeTextRead(text: string): StockItem[] {
  return cleanItems(
    text
      .split(/,|\n|\band\b/)
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ name, quantity: 1, unit: "each", aisle: "other", state: "have" })),
  );
}

const FAKE_PHOTO_ITEMS: StockItem[] = [
  { name: "eggs", quantity: 12, unit: "each", aisle: "dairy-eggs", state: "have" },
  { name: "milk", quantity: 1, unit: "l", aisle: "dairy-eggs", state: "low" },
  { name: "spinach", quantity: 4, unit: "cup", aisle: "produce", state: "have" },
];
