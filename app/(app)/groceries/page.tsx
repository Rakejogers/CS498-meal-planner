import { ArrowRight, ShoppingBasket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GroceryArrival } from "@/components/grocery-arrival";
import {
  getLatestGroceryTrip,
  getMealPlan,
  getPantryItems,
  getPendingGroceryTrip,
  getProfile,
} from "@/lib/data";
import { isKrogerConfigured } from "@/lib/kroger/client";
import { matchGroceries } from "@/lib/kroger/match";
import { isKrogerConnected } from "@/lib/kroger/session";
import { formatWeekOf, localDate, PLAN_TIME_ZONE } from "@/lib/meal-plan";
import { weekShopping } from "@/lib/shopping";
import { GroceryList } from "./grocery-list";

export const metadata: Metadata = { title: "Groceries" };

// What the week's dinners still need after the pantry, in one list. It follows
// the meal plan and the pantry, so changing either changes it too.
export default async function GroceriesPage() {
  const today = localDate(new Date());
  const [plan, { krogerStore }, connected, pendingTrip, pantry] = await Promise.all([
    getMealPlan(today),
    getProfile(),
    isKrogerConnected(),
    getPendingGroceryTrip(),
    getPantryItems(),
  ]);
  const lastTrip = plan && !pendingTrip ? await getLatestGroceryTrip(plan.id) : null;
  const stockedOn =
    lastTrip?.status === "stocked" && lastTrip.settledAt
      ? new Date(lastTrip.settledAt).toLocaleDateString("en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
          timeZone: PLAN_TIME_ZONE,
        })
      : null;
  const cooks = plan?.meals ?? [];
  const dinners = cooks.reduce((sum, meal) => sum + meal.nights, 0);
  const items = plan ? weekShopping(plan.meals, pantry) : [];
  const covered = items.filter((item) => item.status === "have").length;
  // Not awaited: the product search streams in after the list renders. It
  // covers the whole week, so anything put back on the list has a product.
  const matches =
    plan && krogerStore && isKrogerConfigured()
      ? matchGroceries(
          items.map((item) => item.name),
          krogerStore.locationId,
        ).catch((error: unknown) => {
          console.error(
            "Grocery product search failed:",
            error instanceof Error ? error.message : error,
          );
          return items.map((item) => ({ name: item.name, product: null, alternatives: [] }));
        })
      : null;

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-4xl font-medium sm:text-5xl">Your grocery list</h1>
      {plan ? (
        <>
          <p className="mt-3 max-w-xl text-lg text-muted-foreground">
            {dinners > cooks.length
              ? `Everything for your ${dinners} dinners, from ${cooks.length} ${cooks.length === 1 ? "cook" : "cooks"}, the week of ${formatWeekOf(plan.weekStart)}.`
              : `Everything for your ${plan.meals.length} ${plan.meals.length === 1 ? "dinner" : "dinners"} the week of ${formatWeekOf(plan.weekStart)}.`}
            {covered > 0 &&
              ` ${covered} ${covered === 1 ? "thing is" : "things are"} already in your kitchen.`}
          </p>
          {pendingTrip && (
            <GroceryArrival
              key={pendingTrip.id}
              trip={pendingTrip}
              today={today}
              className="mt-8"
            />
          )}
          <GroceryList
            planId={plan.id}
            storeTrip={pendingTrip ? null : { stockedOn: stockedOn && `on ${stockedOn}` }}
            meals={plan.meals.map((meal) => meal.title)}
            items={items}
            matches={matches}
            krogerConnected={connected}
          />
        </>
      ) : (
        <Card className="mt-9 flex max-w-3xl flex-col items-start gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-3xl bg-sage-soft text-sage-ink">
            <ShoppingBasket className="size-7" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h2 className="font-display text-2xl font-medium">Plan your week first.</h2>
            <p className="mt-2 max-w-lg leading-relaxed text-muted-foreground">
              Once you have dinners planned, everything they need shows up here as one list.
            </p>
          </div>
          <Link href="/dashboard" className={buttonVariants()}>
            Plan my week <ArrowRight aria-hidden="true" />
          </Link>
        </Card>
      )}
    </div>
  );
}
