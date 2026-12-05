import { z } from "zod";

// What users tell us about dinners: whether they'd make one again and why they
// swapped one out. Shared by the forms, the server actions, and the planner.

export const MEAL_RATINGS = ["loved", "disliked"] as const;
export type MealRating = (typeof MEAL_RATINGS)[number];

export const SWAP_REASONS = [
  { value: "not-in-mood", label: "Not feeling it" },
  { value: "too-similar", label: "Too much like another dinner" },
  { value: "too-long", label: "Takes too long" },
  { value: "ingredient", label: "Don't like an ingredient" },
] as const;
export type SwapReason = (typeof SWAP_REASONS)[number]["value"];

const values = <T extends { value: string }>(options: readonly T[]) =>
  options.map((option) => option.value) as [T["value"], ...T["value"][]];

export const swapReasonSchema = z.enum(values(SWAP_REASONS));

/** A rating to save, or "none" to clear it. */
export const ratingChoiceSchema = z.enum([...MEAL_RATINGS, "none"]);

/** What earlier dinners tell the next plan. */
export type MealFeedback = {
  loved: { title: string; cuisine: string | null }[];
  disliked: string[];
  swaps: { title: string; reason: SwapReason }[];
};

export const NO_FEEDBACK: MealFeedback = { loved: [], disliked: [], swaps: [] };
