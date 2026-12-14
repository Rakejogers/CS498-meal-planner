import { NextResponse } from "next/server";
import { z } from "zod";
import { readPantryPhotos, readPantryText } from "@/lib/ai/read-pantry";
import { badRequest, jsonBody, mobileUser, unauthorized } from "@/lib/mobile";
import { MAX_PHOTOS } from "@/lib/restock";

export const maxDuration = 120;

const READ_FAILED = "We couldn't read that just now. Please try again.";
const NOTHING_FOUND = "We didn't spot any food in that. Try again, or add items by hand.";

const descriptionSchema = z.object({
  text: z
    .string("Tell us what you have.")
    .trim()
    .min(2, "Tell us what you have.")
    .max(2000, "That's a lot! Try a shorter list, then add more after."),
});

// The app shrinks photos first; this only stops oversized uploads.
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * Reads foods from a description (JSON `{ text }`) or from up to three photos
 * (multipart, each as `photo`), like readKitchenText and readKitchenPhotos in
 * pantry/actions.ts. Saves nothing and keeps no photo.
 */
export async function POST(request: Request) {
  if (!(await mobileUser(request))) return unauthorized();

  let items;
  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const photos = (form?.getAll("photo") ?? []).filter(
      (photo): photo is File => photo instanceof File,
    );
    if (photos.length === 0) return badRequest("Choose a photo of your fridge or pantry.");
    if (photos.length > MAX_PHOTOS)
      return badRequest(`Choose up to ${MAX_PHOTOS} photos at a time.`);
    if (photos.some((photo) => !PHOTO_TYPES.has(photo.type))) {
      return badRequest("Use a JPEG or PNG photo.");
    }
    if (photos.some((photo) => photo.size > MAX_PHOTO_BYTES)) {
      return badRequest("That photo is too large. Try a smaller one.");
    }
    items = await readPantryPhotos(
      await Promise.all(
        photos.map(async (photo) => ({
          data: new Uint8Array(await photo.arrayBuffer()),
          mediaType: photo.type,
        })),
      ),
    );
  } else {
    const parsed = descriptionSchema.safeParse(await jsonBody(request));
    if (!parsed.success) return badRequest(parsed.error.issues[0].message);
    items = await readPantryText(parsed.data.text);
  }

  if (!items) return NextResponse.json({ error: READ_FAILED }, { status: 502 });
  if (items.length === 0) return NextResponse.json({ error: NOTHING_FOUND }, { status: 422 });
  return NextResponse.json({ items });
}
