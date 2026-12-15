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
  getPlannedWeeks,
  getProfile,
  getWeekPlan,
} from "@/lib/data";
import { isKrogerConfigured } from "@/lib/kroger/client";
import { matchGroceries } from "@/lib/kroger/match";
import { isKrogerConnected } from "@/lib/kroger/session";
import {
  currentWeekStart,
  formatWeekOf,
  isPlannableWeek,
  lastPlannableWeek,
  localDate,
  parseWeekStart,
  PLAN_TIME_ZONE,
} from "@/lib/meal-plan";
import { cn } from "@/lib/utils";
import { amountToBuy, weekShopping } from "@/lib/shopping";
import { GroceryList } from "./grocery-list";

export const metadata: Metadata = { title: "Groceries" };

// What the week's dinners still need after the pantry, in one list. It follows
// the meal plan and the pantry, so changing either changes it too. `?week=`
// picks this week's or next week's list; otherwise it's the plan they're
// cooking from.
export default async function GroceriesPage({ searchParams }: PageProps<"/groceries">) {
  const today = localDate(new Date());
  const requested = parseWeekStart((await searchParams).week);
  const week = requested && isPlannableWeek(requested, today) ? requested : null;
  const [plan, plannedWeeks, { krogerStore }, connected, pendingTrip, pantry] = await Promise.all([
    week ? getWeekPlan(week) : getMealPlan(today),
    getPlannedWeeks(),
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
          // What's left to buy and the dinners it's for, so the pick fits the recipes.
          items.map((item) => ({
            name: item.name,
            needed: amountToBuy(item),
            dishes: item.meals.map((position) => plan.meals[position]?.title).filter(Boolean),
          })),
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
    // Each block fades in on its own: a transform on a wrapper would pin the
    // phone's fixed cart bar to the wrapper instead of the screen.
    <div>
      <h1 className="animate-fade-up font-display text-4xl font-medium sm:text-5xl">
        Your grocery list
      </h1>
      {plan && (
        <WeekSwitch
          shown={plan.weekStart}
          thisWeek={currentWeekStart(today)}
          nextWeek={lastPlannableWeek(today)}
          plannedWeeks={plannedWeeks}
        />
      )}
      {plan ? (
        <>
          <p className="mt-3 max-w-xl animate-fade-up text-lg text-muted-foreground">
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
              className="mt-8 animate-fade-up"
            />
          )}
          <GroceryList
            key={plan.id}
            planId={plan.id}
            storeTrip={{ stockedOn: stockedOn && `on ${stockedOn}`, canRecord: !pendingTrip }}
            meals={plan.meals.map((meal) => meal.title)}
            items={items}
            matches={matches}
            kroger={
              isKrogerConfigured()
                ? {
                    connected,
                    store: krogerStore && `${krogerStore.name} · ${krogerStore.address}`,
                  }
                : null
            }
          />
        </>
      ) : (
        <Card className="mt-9 flex max-w-3xl animate-fade-up flex-col items-start gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-3xl bg-sage-soft text-sage-ink">
            <ShoppingBasket className="size-7" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h2 className="font-display text-2xl font-medium">Plan your week first.</h2>
            <p className="mt-2 max-w-lg leading-relaxed text-muted-foreground">
              Once you have dinners planned, everything they need shows up here as one list.
            </p>
          </div>
          <Link href={week ? `/dashboard?week=${week}` : "/dashboard"} className={buttonVariants()}>
            Plan my week <ArrowRight aria-hidden="true" />
          </Link>
        </Card>
      )}
    </div>
  );
}

/**
 * Picks between this week's and next week's lists, shown only when both weeks
 * are planned.
 */
function WeekSwitch({
  shown,
  thisWeek,
  nextWeek,
  plannedWeeks,
}: {
  shown: string;
  thisWeek: string;
  nextWeek: string;
  plannedWeeks: string[];
}) {
  if (!plannedWeeks.includes(thisWeek) || !plannedWeeks.includes(nextWeek)) return null;
  return (
    <nav
      aria-label="Grocery list week"
      className="mt-5 inline-flex animate-fade-up rounded-full border bg-card p-1 shadow-xs"
    >
      {[
        { week: thisWeek, label: "This week" },
        { week: nextWeek, label: "Next week" },
      ].map(({ week, label }) => (
        <Link
          key={week}
          href={`/groceries?week=${week}`}
          aria-current={week === shown ? "page" : undefined}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-4 focus-visible:ring-ring/20",
            week === shown
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
