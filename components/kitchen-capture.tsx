"use client";

import { Camera, Check, ListChecks, Loader2, MessageSquareText, Sparkles, X } from "lucide-react";
import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { readKitchenPhotos, readKitchenText, type KitchenRead } from "@/app/(app)/pantry/actions";
import { OptionCard } from "@/components/option-card";
import { Button } from "@/components/ui/button";
import { formatGroceryAmount } from "@/lib/groceries";
import { KITCHEN_STAPLES, MAX_PHOTOS, type StockItem } from "@/lib/restock";
import { shrinkPhoto } from "@/lib/photos";
import { cn, sentenceCase } from "@/lib/utils";

type Mode = "describe" | "staples";

/**
 * Fills a list of foods without typing each one: a photo of the fridge or
 * shelves, a description in plain words, or tapping common staples. The list
 * is submitted with the surrounding form as JSON in a "pantry" field; nothing
 * is saved until that form is.
 */
export function KitchenCapture({
  footer,
  className,
}: {
  /** Shown under the list, e.g. a save button. Gets how many foods are listed. */
  footer?: (count: number) => ReactNode;
  className?: string;
}) {
  const [draft, setDraft] = useState<StockItem[]>([]);
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState<"photo" | "text" | null>(null);
  const [, startTransition] = useTransition();
  const photoInput = useRef<HTMLInputElement>(null);
  const textId = useId();
  const listId = useId();

  const names = new Set(draft.map((item) => item.name));

  // Newer reads replace an item with the same name, and new names go first.
  const addItems = (items: StockItem[]) => {
    setDraft((current) => {
      const incoming = new Set(items.map((item) => item.name));
      return [...items, ...current.filter((item) => !incoming.has(item.name))];
    });
  };

  const read = (kind: "photo" | "text", request: () => Promise<KitchenRead>) => {
    setError("");
    setReading(kind);
    startTransition(async () => {
      try {
        const result = await request();
        if (result.items) addItems(result.items);
        if (result.error) setError(result.error);
        if (result.items && kind === "text") setText("");
      } catch {
        setError("We couldn't read that just now. Please try again.");
      } finally {
        setReading(null);
      }
    });
  };

  const onPhotos = (files: FileList | null) => {
    const chosen = [...(files ?? [])].slice(0, MAX_PHOTOS);
    if (photoInput.current) photoInput.current.value = "";
    if (chosen.length === 0) return;
    read("photo", async () => {
      const form = new FormData();
      for (const file of chosen) form.append("photo", await shrinkPhoto(file), "kitchen.jpg");
      return readKitchenPhotos(form);
    });
  };

  const toggleStaple = (staple: StockItem) => {
    setDraft((current) =>
      names.has(staple.name)
        ? current.filter((item) => item.name !== staple.name)
        : [...current, staple],
    );
  };

  return (
    <div className={cn("space-y-5", className)}>
      {/* The inputs sit inside the grid, out of flow, so they don't add spacing. */}
      <div className="relative grid gap-3 sm:grid-cols-3">
        <input type="hidden" name="pantry" value={JSON.stringify(draft)} />
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label="Photos of your kitchen"
          onChange={(event) => onPhotos(event.target.files)}
        />

        <OptionCard
          icon={Camera}
          tile="bg-sky-soft text-sky-ink"
          title="Snap a photo"
          hint="Fridge, freezer, or shelves"
          onClick={() => photoInput.current?.click()}
          disabled={reading !== null}
        />
        <OptionCard
          icon={MessageSquareText}
          tile="bg-saffron-soft text-saffron-ink"
          title="Describe it"
          hint="Say it like you'd text it"
          pressed={mode === "describe"}
          onClick={() => setMode(mode === "describe" ? null : "describe")}
        />
        <OptionCard
          icon={ListChecks}
          tile="bg-sage-soft text-sage-ink"
          title="Tap staples"
          hint="Salt, oil, eggs, and more"
          pressed={mode === "staples"}
          onClick={() => setMode(mode === "staples" ? null : "staples")}
        />
      </div>

      {mode === "describe" && (
        <div className="animate-fade-up space-y-3">
          <label htmlFor={textId} className="text-sm font-medium">
            What do you have?
          </label>
          <textarea
            id={textId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && text.trim()) {
                event.preventDefault();
                read("text", () => readKitchenText(text));
              }
            }}
            rows={3}
            maxLength={2000}
            placeholder="A dozen eggs, half a bag of rice, chicken thighs in the freezer, some spinach…"
            className="w-full resize-none rounded-2xl border border-input bg-card px-4 py-3 text-[15px] shadow-xs outline-none placeholder:text-muted-foreground/70 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/10"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!text.trim() || reading !== null}
            onClick={() => read("text", () => readKitchenText(text))}
          >
            {reading === "text" ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {reading === "text" ? "Reading…" : "Find the foods"}
          </Button>
        </div>
      )}

      {mode === "staples" && (
        <div className="animate-fade-up">
          <p className="text-sm font-medium">Tap what you usually keep around</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {KITCHEN_STAPLES.map((staple) => {
              const on = names.has(staple.name);
              return (
                <button
                  key={staple.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleStaple(staple)}
                  className={cn(
                    "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors outline-none focus-visible:ring-4 focus-visible:ring-ring/20",
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-card hover:bg-secondary",
                  )}
                >
                  {on && <Check className="size-3.5" aria-hidden />}
                  {sentenceCase(staple.name)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {reading === "photo" && (
        <div
          role="status"
          className="flex animate-fade-up items-center gap-3 rounded-2xl bg-sky-soft px-4 py-3 text-sm text-sky-ink"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Looking through your photo for food…
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-2xl bg-tomato-soft px-4 py-3 text-sm text-tomato-ink">
          {error}
        </p>
      )}

      {draft.length > 0 && (
        <div className="animate-fade-up rounded-2xl border bg-muted/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <p id={listId} className="text-sm font-medium">
              {draft.length === 1 ? "1 food to add" : `${draft.length} foods to add`}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-my-2 text-muted-foreground"
              onClick={() => setDraft([])}
            >
              Clear
            </Button>
          </div>
          <ul aria-labelledby={listId} className="mt-3 flex flex-wrap gap-2">
            {draft.map((item) => (
              <li
                key={item.name}
                className="inline-flex animate-pop-in items-center gap-1.5 rounded-full border bg-card py-1 pr-1 pl-3 text-sm"
              >
                <span className="font-medium">{sentenceCase(item.name)}</span>
                <span className="text-muted-foreground tabular-nums">
                  {formatGroceryAmount(item)}
                </span>
                {item.state === "low" && (
                  <span className="rounded-full bg-saffron-soft px-1.5 text-xs text-saffron-ink">
                    low
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((current) => current.filter((entry) => entry.name !== item.name))
                  }
                  className="grid size-7 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/20"
                  aria-label={`Remove ${item.name}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Amounts are rough guesses. You can fix any of them later.
          </p>
        </div>
      )}

      {footer?.(draft.length)}
    </div>
  );
}
