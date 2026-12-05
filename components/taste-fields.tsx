"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { CUISINE_NAMES } from "@/lib/meal-variety";
import { ADVENTUROUSNESS, WEEKNIGHT_MINUTES, type FoodPreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

const OPTION =
  "relative flex cursor-pointer items-center rounded-2xl border bg-card transition-all outline-none active:scale-[0.98] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ring/20 focus-visible:ring-4 focus-visible:ring-ring/20 hover:border-foreground/20 hover:bg-secondary/40";
const SELECTED =
  "border-primary bg-accent ring-1 ring-primary hover:border-primary hover:bg-accent";

/** Cuisines they love, as toggles. Submits each as `cuisines`. */
export function CuisinesField({ initial, onChange }: { initial: string[]; onChange?: () => void }) {
  const [cuisines, setCuisines] = useState(initial);
  const toggle = (name: string) => {
    onChange?.();
    setCuisines((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {CUISINE_NAMES.map((name) => {
          const selected = cuisines.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={selected}
              onClick={() => toggle(name)}
              className={cn(
                OPTION,
                "gap-1.5 rounded-full px-3.5 py-2 text-sm",
                selected && SELECTED,
              )}
            >
              {selected && (
                <Check aria-hidden className="size-3.5 animate-pop-in" strokeWidth={3} />
              )}
              {name}
            </button>
          );
        })}
      </div>
      {cuisines.map((name) => (
        <input key={name} type="hidden" name="cuisines" value={name} />
      ))}
    </>
  );
}

/**
 * How adventurous dinners should be and how long a weeknight dinner can take.
 * Submits `adventurousness` and `weeknightMinutes`.
 */
export function CookingStyleField({
  initial,
  onChange,
}: {
  initial: Pick<FoodPreferences, "adventurousness" | "weeknightMinutes">;
  onChange?: () => void;
}) {
  const [adventurousness, setAdventurousness] = useState(initial.adventurousness);
  const [minutes, setMinutes] = useState(initial.weeknightMinutes);

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2.5 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          New dishes
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ADVENTUROUSNESS.map(({ value, label, hint }) => (
            <label
              key={value}
              className={cn(OPTION, "p-3.5", adventurousness === value && SELECTED)}
            >
              <input
                type="radio"
                name="adventurousness"
                value={value}
                checked={adventurousness === value}
                onChange={() => {
                  onChange?.();
                  setAdventurousness(value);
                }}
                className="sr-only"
              />
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2.5 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Weeknight cooking time
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {WEEKNIGHT_MINUTES.map((value) => (
            <label
              key={value}
              className={cn(
                OPTION,
                "justify-center p-3 text-sm font-medium tabular-nums",
                minutes === value && SELECTED,
              )}
            >
              <input
                type="radio"
                name="weeknightMinutes"
                value={value}
                checked={minutes === value}
                onChange={() => {
                  onChange?.();
                  setMinutes(value);
                }}
                className="sr-only"
              />
              {value === 60 ? "Up to an hour" : `Up to ${value} min`}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
