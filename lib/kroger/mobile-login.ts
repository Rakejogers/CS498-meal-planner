// Kroger logins started from the native app (app/api/mobile/kroger/connect).

/**
 * Kroger logins started from the app carry this prefix on their OAuth state,
 * so /api/kroger/callback hands the code back to the app instead of finishing
 * a browser login. The app checks the rest of the state itself.
 */
export const MOBILE_KROGER_STATE_PREFIX = "mobile.";

/** The app's custom URL scheme callback for a Kroger login. */
export function mobileKrogerReturnUrl(params: Record<string, string>) {
  const url = new URL("plantry://kroger");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}
