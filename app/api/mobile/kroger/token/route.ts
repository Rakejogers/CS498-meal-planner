import { NextResponse } from "next/server";
import { z } from "zod";
import { isKrogerConfigured } from "@/lib/kroger/client";
import { exchangeCode, refreshUserTokens } from "@/lib/kroger/oauth";
import { badRequest, jsonBody, mobileUser, unauthorized } from "@/lib/mobile";

const requestSchema = z.union([
  z.object({ code: z.string().min(1).max(2048) }),
  z.object({ refreshToken: z.string().min(1).max(4096) }),
]);

/**
 * Swaps a Kroger login code (`{ code }`) or a refresh token (`{ refreshToken }`)
 * for the user's Kroger tokens. The app keeps them in the Keychain, the way the
 * web keeps them in an httpOnly cookie, and calls Kroger's cart API itself.
 */
export async function POST(request: Request) {
  if (!(await mobileUser(request))) return unauthorized();
  if (!isKrogerConfigured()) {
    return NextResponse.json({ error: "Kroger isn't set up on this site yet." }, { status: 503 });
  }
  const parsed = requestSchema.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest("Connect Kroger again.");

  try {
    const tokens =
      "code" in parsed.data
        ? await exchangeCode(parsed.data.code)
        : await refreshUserTokens(parsed.data.refreshToken);
    return NextResponse.json(tokens);
  } catch (error) {
    console.error("mobile Kroger token failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Connect Kroger again." }, { status: 401 });
  }
}
