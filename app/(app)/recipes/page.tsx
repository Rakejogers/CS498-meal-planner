import { Ban, BookOpen, CalendarPlus, Clock, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { recipeSourceLabel, unsafeRecipes, type Recipe } from "@/lib/cookbook";
import { getFoodPreferences, getProfile, getRecipes } from "@/lib/data";
import { addDays, currentWeekStart, localDate } from "@/lib/meal-plan";
import { CookbookMix } from "./cookbook-mix";
import { RecipeImport } from "./recipe-import";

export const metadata: Metadata = { title: "Recipes" };

// Cards arrive one after another rather than all at once.
const stagger = (index: number) => ({ animationDelay: `${Math.min(index, 8) * 50}ms` });

export default async function RecipesPage() {
  const [recipes, preferences, { cookbookMix }] = await Promise.all([
    getRecipes(),
    getFoodPreferences(),
    getProfile(),
  ]);
  const thisWeek = currentWeekStart(localDate(new Date()));
  const unsafe = unsafeRecipes(recipes, preferences);

  return (
    <div className="animate-fade-up">
      <h1 className="font-display text-4xl font-medium sm:text-5xl">Your recipes</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
        Dinners you loved and recipes you bring in from anywhere. We&apos;ll work them back into
        your weeks, exactly as you saved them.
      </p>

      <section aria-labelledby="add-recipe" className="mt-10">
        <h2 id="add-recipe" className="font-display text-2xl font-medium">
          Add a recipe
        </h2>
        <div className="mt-4">
          <RecipeImport />
        </div>
      </section>

      <section aria-labelledby="saved-recipes" className="mt-12">
        <h2 id="saved-recipes" className="font-display text-2xl font-medium">
          Saved recipes
          {recipes.length > 0 && (
            <span className="ml-2 font-sans text-base font-normal text-muted-foreground tabular-nums">
              {recipes.length}
            </span>
          )}
        </h2>

        {recipes.length === 0 ? (
          <Card className="mt-4 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
            <span
              aria-hidden
              className="grid size-12 shrink-0 place-items-center rounded-2xl bg-plum-soft text-plum-ink"
            >
              <BookOpen className="size-6" />
            </span>
            <p className="text-muted-foreground">
              Nothing saved yet. Tap{" "}
              <span className="font-medium text-foreground">Save recipe</span> on a dinner you
              liked, or mark one you made as{" "}
              <span className="font-medium text-foreground">Make it again</span>, and it lands here.
            </p>
          </Card>
        ) : (
          <>
            <div className="mt-4">
              <CookbookMix mix={cookbookMix} />
            </div>
            <ul
              aria-label="Saved recipes"
              className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {recipes.map((recipe, index) => (
                <li key={recipe.id} className="animate-fade-up" style={stagger(index)}>
                  <RecipeCard
                    recipe={recipe}
                    thisWeek={thisWeek}
                    blockedFood={unsafe.get(recipe)}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function RecipeCard({
  recipe,
  thisWeek,
  blockedFood,
}: {
  recipe: Recipe;
  thisWeek: string;
  blockedFood: string | undefined;
}) {
  const queued =
    recipe.queuedFor === thisWeek
      ? "This week"
      : recipe.queuedFor === addDays(thisWeek, 7)
        ? "Next week"
        : null;
  const untried = recipe.lastPlanned === null && recipe.source !== "plan";

  return (
    // The title's link covers the card, so the whole card opens the recipe.
    <Card className="relative flex h-full flex-col p-5 transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(28,41,32,0.05),0_16px_32px_-16px_rgba(28,41,32,0.18)] has-[a:focus-visible]:ring-4 has-[a:focus-visible]:ring-ring/20">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {recipeSourceLabel(recipe)}
      </p>
      <h3 className="mt-2 font-display text-xl font-medium wrap-anywhere">
        <Link
          href={`/recipes/${recipe.id}`}
          className="outline-none after:absolute after:inset-0 after:rounded-3xl"
        >
          {recipe.title}
        </Link>
      </h3>
      {recipe.summary && (
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-foreground/75">
          {recipe.summary}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
          <Clock aria-hidden className="size-4" />
          {recipe.totalMinutes} min
        </span>
        {queued && (
          <Badge tone="sky">
            <CalendarPlus aria-hidden />
            {queued}
          </Badge>
        )}
        {untried && (
          <Badge tone="saffron">
            <Sparkles aria-hidden />
            Not tried yet
          </Badge>
        )}
        {!recipe.rotate && <Badge>Only when you add it</Badge>}
        {blockedFood && (
          <Badge tone="tomato">
            <Ban aria-hidden />
            Uses {blockedFood}
          </Badge>
        )}
      </div>
    </Card>
  );
}
