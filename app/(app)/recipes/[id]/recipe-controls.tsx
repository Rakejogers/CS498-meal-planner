"use client";

import { CalendarCheck, CalendarPlus, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useOptimistic, useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  planRecipe,
  removeRecipe,
  setRecipeRotation,
  unqueueRecipe,
  type PlanRecipeState,
} from "../actions";

export type WeekStatus = {
  weekStart: string;
  /** "this week" or "next week". */
  name: string;
  /** Whether the week has a plan yet. */
  planned: boolean;
  /** The dinner in that week's plan made from this recipe, if there is one. */
  mealId: string | null;
  /** Whether they asked for this recipe in that week. */
  queued: boolean;
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Putting a recipe in a week, whether it comes back on its own, and removing it. */
export function RecipeControls({
  recipeId,
  weeks,
  rotate,
  blocked,
}: {
  recipeId: string;
  weeks: WeekStatus[];
  rotate: boolean;
  /** It uses a food they can't eat, so it can't be planned. */
  blocked: boolean;
}) {
  return (
    <Card className="mt-8 max-w-3xl divide-y">
      {!blocked && (
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {weeks.map((week) => (
            <WeekRow key={week.weekStart} recipeId={recipeId} week={week} />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        {!blocked && <RotationToggle recipeId={recipeId} rotate={rotate} />}
        <RemoveRecipe recipeId={recipeId} />
      </div>
    </Card>
  );
}

function WeekRow({ recipeId, week }: { recipeId: string; week: WeekStatus }) {
  const [state, formAction, pending] = useActionState<PlanRecipeState, FormData>(planRecipe, {});

  if (week.mealId) {
    return (
      <div>
        <p className="flex items-center gap-2 font-medium text-sage-ink">
          <CalendarCheck aria-hidden className="size-4" />
          In {week.name}&apos;s plan
        </p>
        <Link
          href={`/meals/${week.mealId}`}
          className={cn(buttonVariants({ variant: "link" }), "h-auto px-0")}
        >
          See it in your week
        </Link>
      </div>
    );
  }

  if (week.queued) {
    return (
      <div>
        <p className="flex items-center gap-2 font-medium text-sky-ink">
          <CalendarCheck aria-hidden className="size-4" />
          Saved for {week.name}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          It&apos;ll be one of the dinners when you plan {week.name}.
        </p>
        <form action={unqueueRecipe} className="mt-2">
          <input type="hidden" name="id" value={recipeId} />
          <Button type="submit" variant="ghost" size="sm" className="-ml-3">
            Don&apos;t plan it
          </Button>
        </form>
      </div>
    );
  }

  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={recipeId} />
      <input type="hidden" name="weekStart" value={week.weekStart} />
      <Button type="submit" variant="outline" disabled={pending} className="w-full sm:w-auto">
        {pending ? <Loader2 className="animate-spin" /> : <CalendarPlus aria-hidden />}
        Add to {week.name}
      </Button>
      <p className="mt-2 text-sm text-muted-foreground">
        {week.planned
          ? `Adds it as one more dinner ${week.name}.`
          : `${capitalize(week.name)}'s plan will include it.`}
      </p>
      {state.error && !pending && (
        <p role="alert" className="mt-2 text-sm text-tomato-ink">
          {state.error}
        </p>
      )}
    </form>
  );
}

function RotationToggle({ recipeId, rotate }: { recipeId: string; rotate: boolean }) {
  const [on, setOn] = useOptimistic(rotate);
  const [, startTransition] = useTransition();
  const id = useId();

  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={`${id}-hint`}
        onClick={() =>
          startTransition(async () => {
            setOn(!on);
            const form = new FormData();
            form.set("id", recipeId);
            form.set("rotate", on ? "off" : "on");
            await setRecipeRotation(form);
          })
        }
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors outline-none focus-visible:ring-4 focus-visible:ring-ring/20",
          on ? "bg-primary" : "bg-input",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block size-5 rounded-full bg-card shadow-sm transition-transform",
            on ? "translate-x-5.5" : "translate-x-0.5",
          )}
        />
      </button>
      <div>
        <label htmlFor={id} className="cursor-pointer text-sm font-medium">
          Bring it back on its own
        </label>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {on ? "Plans work it in now and then." : "It's planned only when you add it to a week."}
        </p>
      </div>
    </div>
  );
}

function RemoveRecipe({ recipeId }: { recipeId: string }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        onClick={() => setConfirming(true)}
      >
        <Trash2 aria-hidden /> Remove
      </Button>
    );
  }
  return (
    <form action={removeRecipe} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={recipeId} />
      <span className="text-sm">Remove it from your recipes?</span>
      <Button type="submit" variant="accent" size="sm">
        Remove
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
    </form>
  );
}
