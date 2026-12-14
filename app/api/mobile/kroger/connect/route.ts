import { NextResponse, type NextRequest } from "next/server";
import { isKrogerConfigured } from "@/lib/kroger/client";
import { krogerAuthorizeUrl } from "@/lib/kroger/oauth";
import { MOBILE_KROGER_STATE_PREFIX, mobileKrogerReturnUrl } from "@/lib/kroger/mobile-login";

/**
 * Starts a Kroger login from the app's in-app browser. The app makes a random
 * `state` and checks it when /api/kroger/callback hands the code back on its
 * URL scheme. No Plantry session is needed here: the code is only useful to
 * the signed-in app that exchanges it at /api/mobile/kroger/token.
 */
export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get("state") ?? "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) {
    return NextResponse.redirect(mobileKrogerReturnUrl({ error: "error" }));
  }
  if (!isKrogerConfigured()) {
    return NextResponse.redirect(mobileKrogerReturnUrl({ state, error: "unavailable" }));
  }
  return NextResponse.redirect(krogerAuthorizeUrl(MOBILE_KROGER_STATE_PREFIX + state));
}
