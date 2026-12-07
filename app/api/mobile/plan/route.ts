import { NextResponse } from "next/server";
import { z } from "zod";
import { planWeek } from "@/lib/ai/plan-week";
import { householdSizeSchema, MAX_MEALS_PER_WEEK } from "@/lib/household";
import { swapReasonSchema } from "@/lib/meal-feedback";
import { UNITS } from "@/lib/meal-plan";
import { PROTEINS } from "@/lib/meal-variety";
import { badRequest, jsonBody, mobileUser, unauthorized } from "@/lib/mobile";
import { pantryStateSchema } from "@/lib/pantry";
import { foodPreferencesSchema } from "@/lib/preferences";

// Planning a week can take half a minute.
export const maxDuration = 120;

const title = z.string().min(1).max(80);

const requestSchema = z.object({
  dinners: z.number().int().min(1).max(MAX_MEALS_PER_WEEK),
  householdSize: householdSizeSchema,
  nights: z.array(z.number().int().min(1).max(7)).max(MAX_MEALS_PER_WEEK).optional(),
  preferences: foodPreferencesSchema,
  pantry: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        quantity: z.number().nonnegative().max(9999),
        unit: z.enum(UNITS),
        expiresOn: z.string().nullable(),
        state: pantryStateSchema,
      }),
    )
    .max(300)
    .optional(),
  avoid: z.array(title).max(120).optional(),
  shopping: z.array(z.string().max(60)).max(300).optional(),
  recentCuisines: z.array(z.string().max(40)).max(40).optional(),
  avoidProteins: z.array(z.enum(PROTEINS)).optional(),
  feedback: z
    .object({
      loved: z.array(z.object({ title, cuisine: z.string().max(40).nullable() })).max(24),
      disliked: z.array(title).max(24),
      swaps: z.array(z.object({ title, reason: swapReasonSchema })).max(24),
    })
    .optional(),
  swap: z
    .object({
      title,
      reason: swapReasonSchema,
      totalMinutes: z.number().int().min(5).max(240),
      ingredients: z.array(z.string().max(60)).max(30),
    })
    .optional(),
});

/**
 * Plans dinners for the native app, which gathers the request from the user's
 * saved data and saves the result itself (see dashboard/actions.ts for the web
 * version of both). Same planner, same safety checks.
 */
export async function POST(request: Request) {
  if (!(await mobileUser(request))) return unauthorized();
  const parsed = requestSchema.safeParse(await jsonBody(request));
  if (!parsed.success) return badRequest(parsed.error.issues[0].message);

  const plan = await planWeek(parsed.data);
  if (!plan.ok) {
    return NextResponse.json(
      { error: "We couldn't plan your dinners. Please try again." },
      { status: 502 },
    );
  }
  return NextResponse.json({ meals: plan.meals });
}
