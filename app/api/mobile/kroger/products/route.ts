import { NextResponse } from "next/server";
import { z } from "zod";
import { isKrogerConfigured } from "@/lib/kroger/client";
import { matchGroceries } from "@/lib/kroger/match";
import { badRequest, jsonBody, mobileUser, unauthorized } from "@/lib/mobile";

const requestSchema = z.object({
  locationId: z.string().regex(/^[A-Za-z0-9]{1,20}$/),
  names: z.array(z.string().trim().min(1).max(80)).max(80),
});

/** One store product, or none, per grocery ingredient, for the user to review. */
export async function POST(request: Request) {
  if (!(await mobileUser(request))) return unauthorized();
  if (!isKrogerConfigured()) {
    return NextResponse.json({ error: "Kroger isn't set up on this site yet." }, { status: 503 });
  }
  const parsed = requestSchema.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest("That grocery list is out of date.");

  // A failed lookup leaves that ingredient unmatched instead of failing them all.
  const matches = await matchGroceries(parsed.data.names, parsed.data.locationId);
  return NextResponse.json({ matches });
}
