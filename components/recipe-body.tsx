import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatGroceryAmount } from "@/lib/groceries";
import type { Ingredient } from "@/lib/meal-plan";
import { isPantryAvailable } from "@/lib/pantry";
import { sentenceCase } from "@/lib/utils";

/**
 * A recipe's ingredients beside its numbered steps, as on a recipe card.
 * Ingredients on hand are marked when `pantry` is given.
 */
export function RecipeBody({
  ingredients,
  steps,
  ingredientsHeading = "Ingredients",
  pantry,
  className,
}: {
  ingredients: Pick<Ingredient, "name" | "quantity" | "unit">[];
  steps: string[];
  ingredientsHeading?: string;
  /** Foods they have on hand. */
  pantry?: ReadonlySet<string>;
  className?: string;
}) {
  return (
    <div
      className={className ?? "mt-10 grid items-start gap-10 lg:grid-cols-[22rem_minmax(0,1fr)]"}
    >
      <section aria-labelledby="ingredients" className="lg:sticky lg:top-24">
        <h2 id="ingredients" className="font-display text-2xl font-medium">
          {ingredientsHeading}
        </h2>
        <Card className="mt-4 overflow-hidden">
          <ul aria-labelledby="ingredients" className="divide-y">
            {ingredients.map((ingredient, index) => (
              <li key={index} className="flex items-baseline gap-4 px-5 py-3.5">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium wrap-anywhere">
                      {sentenceCase(ingredient.name)}
                    </span>
                    {pantry && isPantryAvailable(ingredient.name, pantry) && (
                      <Badge tone="sage">In pantry</Badge>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-right font-medium text-primary tabular-nums">
                  {formatGroceryAmount(ingredient)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section aria-labelledby="steps" className="max-w-2xl">
        <h2 id="steps" className="font-display text-2xl font-medium">
          Steps
        </h2>
        <ol aria-labelledby="steps" className="mt-4 space-y-6">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-4">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary font-display text-sm font-medium tabular-nums"
              >
                {index + 1}
              </span>
              <p className="pt-1 leading-relaxed wrap-anywhere">{step}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
