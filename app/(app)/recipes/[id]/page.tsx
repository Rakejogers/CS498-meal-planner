import { ArrowLeft, Ban, Clock, ExternalLink, ShoppingBasket, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecipeBody } from "@/components/recipe-body";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { recipeSourceLabel, unsafeRecipes } from "@/lib/cookbook";
import { getFoodPreferences, getPantryItems, getProfile, getRecipe, getWeekPlan } from "@/lib/data";
import { addDays, currentWeekStart, formatWeekOf, localDate } from "@/lib/meal-plan";
import { availablePantryNames } from "@/lib/pantry";
import { cn } from "@/lib/utils";
import { RecipeControls, type WeekStatus } from "./recipe-controls";

export async function generateMetadata({ params }: PageProps<"/recipes/[id]">): Promise<Metadata> {
  const recipe = await getRecipe((await params).id);
  return { title: recipe?.title ?? "Recipe not found" };
}

// One saved recipe: what's in it, and when it's coming back.
export default async function RecipePage({ params }: PageProps<"/recipes/[id]">) {
  const recipe = await getRecipe((await params).id);
  if (!recipe) notFound();

  const thisWeek = currentWeekStart(localDate(new Date()));
  const nextWeek = addDays(thisWeek, 7);
  const [{ householdSize }, preferences, pantryItems, thisPlan, nextPlan] = await Promise.all([
    getProfile(),
    getFoodPreferences(),
    getPantryItems(),
    getWeekPlan(thisWeek),
    getWeekPlan(nextWeek),
  ]);
  const blockedFood = unsafeRecipes([recipe], preferences).get(recipe) ?? null;

  const weeks: WeekStatus[] = [
    { weekStart: thisWeek, name: "this week", plan: thisPlan },
    { weekStart: nextWeek, name: "next week", plan: nextPlan },
  ].map(({ weekStart, name, plan }) => {
    const meal = plan?.meals.find((planned) => planned.title === recipe.title);
    return {
      weekStart,
      name,
      planned: plan !== null,
      mealId: meal?.id ?? null,
      queued: recipe.queuedFor === weekStart,
    };
  });

  return (
    <article className="animate-fade-up">
      <Link
        href="/recipes"
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "-ml-3 text-muted-foreground",
        )}
      >
        <ArrowLeft aria-hidden="true" /> Your recipes
      </Link>

      <header className="mt-6 max-w-3xl">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-muted-foreground">
          {recipe.source === "link" && recipe.sourceUrl ? (
            <a
              href={recipe.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
            >
              {recipeSourceLabel(recipe)}
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          ) : (
            recipeSourceLabel(recipe)
          )}
          {recipe.timesCooked > 0 && (
            <span>· Made {recipe.timesCooked === 1 ? "once" : `${recipe.timesCooked} times`}</span>
          )}
          {recipe.lastPlanned && (
            <span>· Last planned week of {formatWeekOf(recipe.lastPlanned)}</span>
          )}
        </p>
        <h1 className="mt-3 font-display text-4xl font-medium wrap-anywhere sm:text-5xl">
          {recipe.title}
        </h1>
        {recipe.summary && (
          <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{recipe.summary}</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Badge tone="saffron">
            <Clock aria-hidden />
            {recipe.totalMinutes} min
          </Badge>
          <Badge tone="sky">
            <UsersRound aria-hidden />
            Serves {recipe.servings}
          </Badge>
          <Badge tone="sage">
            <ShoppingBasket aria-hidden />
            {recipe.ingredients.length} ingredients
          </Badge>
        </div>
        {blockedFood && (
          <p className="mt-5 flex items-start gap-2 rounded-2xl bg-tomato-soft px-4 py-3 text-sm text-tomato-ink">
            <Ban aria-hidden className="mt-0.5 size-4 shrink-0" />
            This uses {blockedFood}, which you can&apos;t eat, so it stays out of your plans.
          </p>
        )}
      </header>

      <RecipeControls
        recipeId={recipe.id}
        weeks={weeks}
        rotate={recipe.rotate}
        blocked={blockedFood !== null}
      />

      {recipe.servings !== householdSize && (
        <p className="mt-8 text-sm text-muted-foreground">
          Written for {recipe.servings}. When it&apos;s planned, amounts change to feed your{" "}
          {householdSize === 1 ? "household of one" : `${householdSize} people`}.
        </p>
      )}
      <RecipeBody
        ingredients={recipe.ingredients}
        steps={recipe.steps}
        pantry={new Set(availablePantryNames(pantryItems))}
        className="mt-6 grid items-start gap-10 lg:grid-cols-[22rem_minmax(0,1fr)]"
      />
    </article>
  );
}
