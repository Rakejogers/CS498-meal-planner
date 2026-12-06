"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readPantryPhotos, readPantryText } from "@/lib/ai/read-pantry";
import {
  addPantryItem,
  deletePantryItem,
  dismissGroceryTrip,
  getGroceryTrip,
  getPantryItems,
  requireUser,
  stockPantry,
  updatePantryItem,
} from "@/lib/data";
import { localDate } from "@/lib/meal-plan";
import { parsePantryForm } from "@/lib/pantry";
import { MAX_PHOTOS, mergeIntoPantry, parsePantryDraft, type StockItem } from "@/lib/restock";

export type PantryFormState = {
  error?: string;
  saved?: boolean;
};

const FAILED = "We couldn't save that pantry item. Please try again.";
const DUPLICATE = "That ingredient is already in your pantry. Edit it instead.";

function failure(reason: string | null | undefined): PantryFormState {
  if (reason === "duplicate") return { error: DUPLICATE };
  return { error: FAILED };
}

function revalidatePantry() {
  revalidatePath("/pantry");
  revalidatePath("/dashboard");
  revalidatePath("/groceries");
}

export async function createPantryItem(
  _prev: PantryFormState,
  formData: FormData,
): Promise<PantryFormState> {
  const parsed = parsePantryForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { ok, reason } = await addPantryItem(parsed.data);
  if (!ok) return failure(reason);

  revalidatePantry();
  return { saved: true };
}

export async function savePantryItem(
  _prev: PantryFormState,
  formData: FormData,
): Promise<PantryFormState> {
  const id = z.guid().safeParse(formData.get("id"));
  const parsed = parsePantryForm(formData);
  if (!id.success || !parsed.success) {
    return { error: parsed.success ? "Choose a pantry item." : parsed.error.issues[0].message };
  }

  const { ok, reason } = await updatePantryItem(id.data, parsed.data);
  if (!ok) return failure(reason);

  revalidatePantry();
  return { saved: true };
}

export async function removePantryItem(formData: FormData) {
  const id = z.guid().safeParse(formData.get("id"));
  if (!id.success) return;

  await deletePantryItem(id.data);
  revalidatePantry();
}

// ---------------------------------------------------------------------------
// Filling the pantry without typing: a description, a photo, or staples.
// ---------------------------------------------------------------------------

export type KitchenRead = { items?: StockItem[]; error?: string };

const READ_FAILED = "We couldn't read that just now. Please try again.";
const NOTHING_FOUND = "We didn't spot any food in that. Try again, or add items by hand.";

const descriptionSchema = z
  .string("Tell us what you have.")
  .trim()
  .min(2, "Tell us what you have.")
  .max(2000, "That's a lot! Try a shorter list, then add more after.");

/** Foods named in a description like "a dozen eggs and half a bag of rice". Saves nothing. */
export async function readKitchenText(text: string): Promise<KitchenRead> {
  await requireUser();
  const parsed = descriptionSchema.safeParse(text);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const items = await readPantryText(parsed.data);
  if (!items) return { error: READ_FAILED };
  if (items.length === 0) return { error: NOTHING_FOUND };
  return { items };
}

// Photos are shrunk in the browser first; this only stops oversized uploads.
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Foods visible in photos of a fridge, freezer, or shelf. Saves nothing, and keeps no photo. */
export async function readKitchenPhotos(formData: FormData): Promise<KitchenRead> {
  await requireUser();
  const photos = formData.getAll("photo").filter((photo): photo is File => photo instanceof File);
  if (photos.length === 0) return { error: "Choose a photo of your fridge or pantry." };
  if (photos.length > MAX_PHOTOS) return { error: `Choose up to ${MAX_PHOTOS} photos at a time.` };
  if (photos.some((photo) => !PHOTO_TYPES.has(photo.type))) {
    return { error: "Use a JPEG or PNG photo." };
  }
  if (photos.some((photo) => photo.size > MAX_PHOTO_BYTES)) {
    return { error: "That photo is too large. Try a smaller one." };
  }

  const items = await readPantryPhotos(
    await Promise.all(
      photos.map(async (photo) => ({
        data: new Uint8Array(await photo.arrayBuffer()),
        mediaType: photo.type,
      })),
    ),
  );
  if (!items) return { error: READ_FAILED };
  if (items.length === 0) return { error: NOTHING_FOUND };
  return { items };
}

export type AddPantryState = { error?: string; added?: number };

/**
 * Saves the foods the user reviewed (from a photo, a description, or staples).
 * An item already in the pantry takes the new amount.
 */
export async function addPantryItems(
  _prev: AddPantryState,
  formData: FormData,
): Promise<AddPantryState> {
  const items = parsePantryDraft(formData);
  if (!items) return { error: "Those items changed. Please try again." };
  if (items.length === 0) return { error: "Add at least one food first." };

  const writes = mergeIntoPantry(await getPantryItems(), items, { mode: "set" });
  const { ok } = await stockPantry(writes);
  if (!ok) return { error: "We couldn't save those to your pantry. Please try again." };

  revalidatePantry();
  return { added: writes.length };
}

// ---------------------------------------------------------------------------
// Groceries coming home
// ---------------------------------------------------------------------------

export type ArrivalState = { error?: string };

const arrivalSchema = z.object({
  tripId: z.guid(),
  names: z.array(z.string().max(60)).max(80),
});

/**
 * Adds the groceries from one trip that made it home to the pantry. Amounts
 * come from the saved trip, not the form; the form only says which arrived.
 */
export async function stockGroceries(
  _prev: ArrivalState,
  formData: FormData,
): Promise<ArrivalState> {
  let names: unknown;
  try {
    names = JSON.parse(String(formData.get("names") ?? "[]"));
  } catch {
    names = null;
  }
  const parsed = arrivalSchema.safeParse({ tripId: formData.get("tripId"), names });
  if (!parsed.success) return { error: "Choose what made it home." };

  const trip = await getGroceryTrip(parsed.data.tripId);
  if (!trip || trip.status !== "pending") {
    revalidatePantry();
    return { error: "Those groceries were already put away." };
  }

  const arrived = new Set(parsed.data.names);
  const items = trip.items.filter((item) => arrived.has(item.name));
  const writes = mergeIntoPantry(await getPantryItems(), items, {
    mode: "add",
    today: localDate(new Date()),
  });
  // Nothing arrived is still an answer: the trip is settled with no items.
  const { ok, reason } = await stockPantry(writes, trip.id);
  if (!ok && reason !== "handled") {
    return { error: "We couldn't put those away. Please try again." };
  }

  revalidatePantry();
  return {};
}

/** The groceries never came (or weren't bought), so stop asking about them. */
export async function skipGroceries(formData: FormData) {
  const id = z.guid().safeParse(formData.get("tripId"));
  if (!id.success) return;
  await dismissGroceryTrip(id.data);
  revalidatePantry();
}
