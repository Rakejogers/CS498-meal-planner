import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth";
import { requireUser } from "@/lib/data";
import {
  exchangeCode,
  KROGER_SETTINGS_PATH,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_COOKIE_OPTIONS,
  readOAuthState,
  returnUrl,
  type KrogerConnectStatus,
} from "@/lib/kroger/oauth";
import { setSessionCookie } from "@/lib/kroger/session";
import { MOBILE_KROGER_STATE_PREFIX, mobileKrogerReturnUrl } from "@/lib/kroger/mobile-login";

/**
 * Where Kroger sends the user after they sign in there. Must match
 * KROGER_REDIRECT_URI and the redirect URI registered with Kroger.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  // A login the app started (/api/mobile/kroger/connect): hand the code back
  // to the app, which checks the state and exchanges the code with its own
  // session. This route is public in the proxy for that reason; browser
  // logins still need a signed-in user below.
  const state = searchParams.get("state");
  if (state?.startsWith(MOBILE_KROGER_STATE_PREFIX)) {
    const code = searchParams.get("code");
    const appState = state.slice(MOBILE_KROGER_STATE_PREFIX.length);
    return NextResponse.redirect(
      mobileKrogerReturnUrl(
        code
          ? { state: appState, code }
          : {
              state: appState,
              error: searchParams.get("error") === "access_denied" ? "denied" : "error",
            },
      ),
    );
  }

  const user = await requireUser();
  const saved = readOAuthState(request.cookies.get(OAUTH_STATE_COOKIE)?.value);
  const next = safeNextPath(saved?.next, KROGER_SETTINGS_PATH);

  const finish = (status: KrogerConnectStatus) => {
    const response = NextResponse.redirect(returnUrl(next, status, request.url));
    // State is single use.
    response.cookies.set(OAUTH_STATE_COOKIE, "", { ...OAUTH_STATE_COOKIE_OPTIONS, maxAge: 0 });
    return response;
  };

  // Only finish a login this browser started.
  if (!saved || !state || state !== saved.state) return finish("error");

  const code = searchParams.get("code");
  if (!code) return finish(searchParams.get("error") === "access_denied" ? "denied" : "error");

  try {
    const tokens = await exchangeCode(code);
    const response = finish("connected");
    setSessionCookie(response.cookies, user.sub, tokens);
    return response;
  } catch (error) {
    console.error("Kroger code exchange failed:", error);
    return finish("error");
  }
}
