import type { Metadata } from "next";
import { GroceryArrival } from "@/components/grocery-arrival";
import { getPantryItems, getPendingGroceryTrip } from "@/lib/data";
import { localDate } from "@/lib/meal-plan";
import { PantryBoard } from "./pantry-board";

export const metadata: Metadata = { title: "Pantry" };

export default async function PantryPage() {
  const [items, trip] = await Promise.all([getPantryItems(), getPendingGroceryTrip()]);
  const today = localDate(new Date());

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-4xl font-medium sm:text-5xl">Your pantry</h1>
      <p className="mt-3 max-w-xl text-lg text-muted-foreground">
        What&apos;s in your kitchen right now. Dinners are planned around it, and groceries land
        here when they come home.
      </p>
      {trip && <GroceryArrival key={trip.id} trip={trip} today={today} className="mt-8" />}
      <PantryBoard items={items} today={today} />
    </div>
  );
}
