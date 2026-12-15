"use client";

import { Check } from "lucide-react";
import { useId, useOptimistic, useTransition } from "react";
import { COOKBOOK_MIXES, type CookbookMix as Mix } from "@/lib/cookbook";
import { cn } from "@/lib/utils";
import { saveCookbookMixAction } from "./actions";

/** How much of a week saved recipes fill on their own. Saves as soon as one is picked. */
export function CookbookMix({ mix }: { mix: Mix }) {
  const [shown, setShown] = useOptimistic(mix);
  const [, startTransition] = useTransition();
  const labelId = useId();

  return (
    <div>
      <p id={labelId} className="text-sm font-medium">
        How often should your recipes come back?
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="mt-3 grid gap-2 sm:grid-cols-3">
        {COOKBOOK_MIXES.map(({ value, label, hint }) => {
          const checked = shown === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() =>
                startTransition(async () => {
                  setShown(value);
                  const form = new FormData();
                  form.set("mix", value);
                  await saveCookbookMixAction(form);
                })
              }
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-3.5 text-left transition-all outline-none hover:border-primary/40 focus-visible:ring-4 focus-visible:ring-ring/20",
                checked && "border-primary bg-accent/50",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                  checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
                )}
              >
                {checked && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-sm text-muted-foreground">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
