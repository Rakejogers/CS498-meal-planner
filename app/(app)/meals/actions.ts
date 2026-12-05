"use server";

import { revalidatePath } from "next/cache";
import { cookPlannedMeal } from "@/lib/data";

export type CookedFormState = { error?: string };

export async function markMealCooked(
  _prev: CookedFormState,
  formData: FormData,
): Promise<CookedFormState> {
  const id = String(formData.get("id") ?? "");
  const { ok } = await cookPlannedMeal(id);
  if (!ok) return { error: "We couldn't save that. Please try again." };

  revalidatePath("/dashboard");
  revalidatePath("/pantry");
  revalidatePath(`/meals/${id}`);
  return {};
}
