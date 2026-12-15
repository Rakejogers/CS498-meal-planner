import { ArrowLeft, Clock, ShoppingBasket, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CookedMealButton } from "@/components/cooked-meal-button";
import { MealNumber } from "@/components/meal-number";
import { MealRating } from "@/components/meal-rating";
import { RecipeBody } from "@/components/recipe-body";
import { SaveRecipeButton } from "@/components/save-recipe-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getMealRatings, getPantryItems, getPlannedMeal, getRecipes } from "@/lib/data";
import { formatWeekOf } from "@/lib/meal-plan";
import { availablePantryNames } from "@/lib/pantry";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/meals/[id]">): Promise<Metadata> {
  const meal = await getPlannedMeal((await params).id);
  return { title: meal?.title ?? "Dinner not found" };
}

// One planned dinner's full recipe: what to buy and how to cook it.
export default async function MealPage({ params }: PageProps<"/meals/[id]">) {
  const id = (await params).id;
  const [meal, pantryItems, recipes] = await Promise.all([
    getPlannedMeal(id),
    getPantryItems(),
    getRecipes(),
  ]);
  if (!meal) notFound();
  const saved = recipes.find(
    (recipe) => recipe.id === meal.recipeId || recipe.title === meal.title,
  );
  const rating = meal.cookedAt
    ? ((await getMealRatings([meal.title])).get(meal.title) ?? null)
    : null;
  const pantry = new Set(availablePantryNames(pantryItems));

  return (
    <article className="animate-fade-up">
      <Link
        href={`/dashboard?week=${meal.weekStart}`}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "-ml-3 text-muted-foreground",
        )}
      >
        <ArrowLeft aria-hidden="true" /> Your week
      </Link>

      <header className="mt-6 max-w-3xl">
        <p className="flex items-center gap-2.5 text-sm font-medium text-muted-foreground">
          <MealNumber position={meal.position} size="sm" />
          Dinner {meal.position + 1} · Week of {formatWeekOf(meal.weekStart)}
        </p>
        <h1 className="mt-3 font-display text-4xl font-medium wrap-anywhere sm:text-5xl">
          {meal.title}
        </h1>
        {meal.summary && (
          <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{meal.summary}</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Badge tone="saffron">
            <Clock aria-hidden />
            {meal.totalMinutes} min
          </Badge>
          <Badge tone="sky">
            <UsersRound aria-hidden />
            {meal.nights > 1
              ? `Feeds ${meal.servings} people for ${meal.nights} dinners`
              : `Serves ${meal.servings}`}
          </Badge>
          <Badge tone="sage">
            <ShoppingBasket aria-hidden />
            {meal.ingredients.length} ingredients
          </Badge>
          {meal.nights > 1 && <Badge tone="plum">One cook, eat it again later</Badge>}
          <CookedMealButton id={meal.id} cooked={meal.cookedAt !== null} />
          {meal.cookedAt && <MealRating id={meal.id} title={meal.title} rating={rating} />}
          <SaveRecipeButton mealId={meal.id} recipeId={saved?.id ?? null} />
        </div>
      </header>

      <RecipeBody
        ingredients={meal.ingredients}
        steps={meal.steps}
        ingredientsHeading={
          meal.nights > 1 ? `Ingredients for all ${meal.nights} dinners` : "Ingredients"
        }
        pantry={pantry}
      />
    </article>
  );
}
