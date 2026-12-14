import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isKrogerConfigured } from "@/lib/kroger/client";
import { getStore, searchStores } from "@/lib/kroger/stores";
import { badRequest, mobileUser, unauthorized } from "@/lib/mobile";

const UNREACHABLE = "We couldn't reach Kroger. Please try again in a moment.";
const UNAVAILABLE = "Kroger isn't set up on this site yet.";

const zipSchema = z
  .string()
  .trim()
  .regex(/^\d{5}$/, "Enter a 5-digit ZIP code.");
const locationIdSchema = z.string().regex(/^[A-Za-z0-9]{1,20}$/);

/**
 * `?zip=45202` lists stores near a ZIP code. `?locationId=…` looks one store
 * up, so the app saves Kroger's name and address rather than its own copy.
 */
export async function GET(request: NextRequest) {
  if (!(await mobileUser(request))) return unauthorized();
  if (!isKrogerConfigured()) return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
  const params = request.nextUrl.searchParams;

  try {
    if (params.has("locationId")) {
      const id = locationIdSchema.safeParse(params.get("locationId"));
      if (!id.success) return badRequest("Pick a store from the list.");
      const store = await getStore(id.data);
      if (!store) return badRequest("Kroger doesn't know that store. Try searching again.");
      return NextResponse.json({ store });
    }
    const zip = zipSchema.safeParse(params.get("zip") ?? "");
    if (!zip.success) return badRequest(zip.error.issues[0].message);
    return NextResponse.json({ stores: await searchStores(zip.data) });
  } catch (error) {
    console.error("mobile Kroger stores failed:", error);
    return NextResponse.json({ error: UNREACHABLE }, { status: 502 });
  }
}
