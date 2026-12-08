"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createGroceryTrip, getMealPlanById, getPantryItems, getProfile } from "@/lib/data";
import { addToCart } from "@/lib/kroger/cart";
import { approvedCartItems, type ReviewedProduct } from "@/lib/kroger/approval";
import { productChoices } from "@/lib/kroger/match";
import { getKrogerAccessToken } from "@/lib/kroger/session";
import { purchasedAmount, type TripItem } from "@/lib/restock";
import { amountToBuy, packagesNeeded, weekShopping } from "@/lib/shopping";

export type CartFormState = {
  error?: string;
  added?: number;
};

const submissionSchema = z.object({
  planId: z.guid(),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        upc: z.string().trim().min(1).max(32),
      }),
    )
    .max(80),
});

const FAILED = "Kroger couldn't add these to your cart. Please try again.";
const STALE = "A product changed. Refresh the list and review it again.";

/**
 * Adds the products the user approved to their Kroger cart. Each product is
 * checked against the current grocery list and a fresh store search, so a
 * rejected ingredient or an edited request is not submitted.
 */
export async function addApprovedGroceries(
  _prev: CartFormState,
  formData: FormData,
): Promise<CartFormState> {
  let items: unknown = [];
  try {
    items = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { error: "Choose the products to add." };
  }
  const parsed = submissionSchema.safeParse({ planId: formData.get("planId"), items });
  if (!parsed.success || parsed.data.items.length === 0) {
    return { error: "Approve at least one product." };
  }

  // The list can be for this week or next, so the plan comes from the form;
  // the loader only finds the user's own.
  const [plan, { krogerStore }, pantry] = await Promise.all([
    getMealPlanById(parsed.data.planId),
    getProfile(),
    getPantryItems(),
  ]);
  if (!plan) return { error: "That grocery list is out of date. Refresh and try again." };
  if (!krogerStore) return { error: "Choose your Kroger store first." };

  const token = await getKrogerAccessToken();
  if (!token) return { error: "Connect Kroger to add these to your cart." };

  // Anything on the week's list can be bought, including what the pantry
  // covers (the user can ask for it anyway); amounts are what it's short.
  const list = weekShopping(plan.meals, pantry);
  const onList = new Set(list.map((item) => item.name));
  if (parsed.data.items.some((item) => !onList.has(item.name))) return { error: STALE };
  let products: Awaited<ReturnType<typeof productChoices>>;
  try {
    products = await productChoices(
      parsed.data.items.map((item) => item.name),
      krogerStore.locationId,
    );
  } catch (error) {
    console.error(
      "addApprovedGroceries search failed:",
      error instanceof Error ? error.message : error,
    );
    return { error: FAILED };
  }

  const matches = new Map(
    [...products].map(([name, choices]) => [name, choices.map((product) => product.upc)]),
  );
  // Each line, with how many packages cover what's needed.
  const lines = parsed.data.items.flatMap((item) => {
    const grocery = list.find((entry) => entry.name === item.name);
    const product = products.get(item.name)?.find((choice) => choice.upc === item.upc);
    if (!grocery || !product) return [];
    const needed = amountToBuy(grocery);
    return [{ grocery, product, needed, packages: packagesNeeded(needed, product.size) }];
  });
  const cartItems = approvedCartItems(
    parsed.data.items satisfies ReviewedProduct[],
    onList,
    matches,
    new Map(lines.map((line) => [line.grocery.name, line.packages])),
  );
  if (!cartItems) return { error: STALE };

  try {
    await addToCart(token, cartItems);
  } catch (error) {
    console.error("addApprovedGroceries failed:", error instanceof Error ? error.message : error);
    return { error: FAILED };
  }

  // Remember what was ordered, so the pantry can take it in once it arrives.
  // The cart already has it, so a failure here only skips that step.
  const ordered = lines.map(({ grocery, product, needed, packages }): TripItem => ({
    name: grocery.name,
    ...purchasedAmount(needed, product.size, packages),
    aisle: grocery.aisle,
    product: [packages > 1 ? `${packages} ×` : null, product.name, product.size]
      .filter(Boolean)
      .join(" ")
      .slice(0, 200),
  }));
  await createGroceryTrip({ planId: plan.id, source: "kroger", items: ordered });
  revalidatePath("/groceries");
  revalidatePath("/pantry");
  revalidatePath("/dashboard");
  return { added: cartItems.length };
}

export type StoreTripState = { error?: string };

const storeTripSchema = z.object({
  planId: z.guid(),
  names: z.array(z.string().max(60)).max(80),
});

/**
 * The user shopped this week's list themselves. Records the trip so they can
 * check off what they bought and put it in the pantry. The form sends which
 * items were on their list (it can include ones they added from the pantry);
 * amounts come from the list itself.
 */
export async function recordStoreTrip(
  _prev: StoreTripState,
  formData: FormData,
): Promise<StoreTripState> {
  let names: unknown;
  try {
    names = JSON.parse(String(formData.get("names") ?? "[]"));
  } catch {
    names = null;
  }
  const parsed = storeTripSchema.safeParse({ planId: formData.get("planId"), names });
  if (!parsed.success) return { error: "That grocery list is out of date. Refresh and try again." };
  const [plan, pantry] = await Promise.all([getMealPlanById(parsed.data.planId), getPantryItems()]);
  if (!plan) return { error: "That grocery list is out of date. Refresh and try again." };

  const listed = new Set(parsed.data.names);
  const items = weekShopping(plan.meals, pantry)
    .filter((grocery) => listed.has(grocery.name))
    .map((grocery): TripItem => ({
      name: grocery.name,
      ...purchasedAmount(amountToBuy(grocery), null),
      aisle: grocery.aisle,
      product: null,
    }));
  if (items.length === 0) return { error: "There's nothing on your list to put away." };
  const { ok } = await createGroceryTrip({ planId: plan.id, source: "store", items });
  if (!ok) return { error: "We couldn't start putting these away. Please try again." };

  revalidatePath("/groceries");
  revalidatePath("/pantry");
  revalidatePath("/dashboard");
  return {};
}
