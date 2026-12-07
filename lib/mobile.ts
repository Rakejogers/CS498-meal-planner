import "server-only";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";
import { supabaseFetch } from "@/lib/supabase/fetch";

// The native app's API (app/api/mobile/). The app reads and writes the user's
// data through Supabase directly, where RLS protects it; these routes only do
// what needs a server secret: asking the model and calling Kroger. They take
// the user's Supabase access token as `Authorization: Bearer <token>` instead
// of the cookie session, so `/api/mobile` is a public route in the proxy and
// every handler checks the token itself.

/** The verified JWT claims for the request's bearer token, or null. */
export async function mobileUser(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return null;
  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: supabaseFetch },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  return error || !data?.claims ? null : data.claims;
}

export const unauthorized = () =>
  NextResponse.json({ error: "Your session expired. Sign in again." }, { status: 401 });

export const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

/** The request body as JSON, or undefined when it isn't JSON. */
export async function jsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
