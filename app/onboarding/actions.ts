"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { generatePlan } from "@/app/(app)/dashboard/actions";
import { APP_HOME } from "@/lib/auth";
import { requireUser, saveFoodPreferences, saveHousehold, stockPantry } from "@/lib/data";
import { parseHouseholdForm } from "@/lib/household";
import { localDate, upcomingWeekStart } from "@/lib/meal-plan";
import { parseFoodPreferencesForm } from "@/lib/preferences";
import { mergeIntoPantry, parsePantryDraft } from "@/lib/restock";
import { createClient } from "@/lib/supabase/server";

export type OnboardingFormState = {
  error?: string;
};

const SAVE_FAILED = "We couldn't save your answers. Please try again.";

/** Marks first-time setup as done, so the app stops sending the user here. */
async function markOnboarded() {
  const user = await requireUser();
  const supabase = await createClient();

  const { error } = await supabase
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", user.sub);
  if (error) console.error("markOnboarded failed:", error.message);

  return { ok: !error };
}

export async function completeOnboarding(
  _prev: OnboardingFormState,
  formData: FormData,
): Promise<OnboardingFormState> {
  // "Skip for now" finishes setup without saving any answers.
  if (formData.get("intent") !== "skip") {
    const household = parseHouseholdForm(formData);
    if (!household.success) return { error: household.error.issues[0].message };
    const preferences = parseFoodPreferencesForm(formData);
    if (!preferences.success) return { error: preferences.error.issues[0].message };
    const pantry = parsePantryDraft(formData);
    if (!pantry) return { error: "Your kitchen list changed. Please try again." };

    // Answers first: a retry after a partial failure just saves them again.
    if (!(await saveHousehold(household.data)).ok) return { error: SAVE_FAILED };
    if (!(await saveFoodPreferences(preferences.data)).ok) return { error: SAVE_FAILED };
    // Before the first plan, so it can cook from what's already there. A new
    // account has no pantry yet, and reading it here would leave the plan below
    // with this request's cached, empty copy.
    if (pantry.length > 0) {
      const writes = mergeIntoPantry([], pantry, { mode: "set" });
      if (!(await stockPantry(writes)).ok) return { error: SAVE_FAILED };
    }
  }
  if (!(await markOnboarded()).ok) return { error: SAVE_FAILED };

  // Finishing setup plans the first week, so the dashboard opens on dinners.
  // This runs after the saves, so it plans from the answers just given. If it
  // fails, the dashboard still offers "Plan my week".
  // On a Monday that's this week; any other day it's next week, leaving time to shop.
  if (formData.get("intent") !== "skip") {
    await generatePlan(upcomingWeekStart(localDate(new Date())));
  }

  // The browser may still hold app pages that redirected here before setup.
  revalidatePath("/", "layout");
  redirect(APP_HOME);
}
