"use client";

import {
  Ban,
  Camera,
  Clock,
  Link2,
  Loader2,
  MessageSquareText,
  ShoppingBasket,
  UsersRound,
} from "lucide-react";
import { useActionState, useId, useRef, useState, useTransition } from "react";
import { OptionCard } from "@/components/option-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MAX_RECIPE_PHOTOS } from "@/lib/cookbook";
import { formatGroceryAmount } from "@/lib/groceries";
import { shrinkPhoto } from "@/lib/photos";
import { cn, sentenceCase } from "@/lib/utils";
import {
  readRecipeLink,
  readRecipePhotosAction,
  readRecipeTextAction,
  saveImportedRecipe,
  type RecipeRead,
  type SaveRecipeState,
} from "./actions";

type Mode = "link" | "photo" | "text";

const READING: Record<Mode, string> = {
  link: "Reading the recipe on that page…",
  photo: "Reading your photo…",
  text: "Tidying up the recipe…",
};

/**
 * Brings in a recipe from a link, photos, or pasted text. What was read shows
 * as a recipe card to check before it's saved.
 */
export function RecipeImport() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [read, setRead] = useState<RecipeRead>({});
  const [reading, setReading] = useState<Mode | null>(null);
  const [, startTransition] = useTransition();
  const photoInput = useRef<HTMLInputElement>(null);
  const linkId = useId();
  const textId = useId();

  const run = (kind: Mode, request: () => Promise<RecipeRead>) => {
    setRead({});
    setReading(kind);
    startTransition(async () => {
      try {
        setRead(await request());
      } catch {
        setRead({ error: "We couldn't read that just now. Please try again." });
      } finally {
        setReading(null);
      }
    });
  };

  const onPhotos = (files: FileList | null) => {
    const chosen = [...(files ?? [])].slice(0, MAX_RECIPE_PHOTOS);
    if (photoInput.current) photoInput.current.value = "";
    if (chosen.length === 0) return;
    setMode("photo");
    run("photo", async () => {
      const form = new FormData();
      for (const file of chosen) form.append("photo", await shrinkPhoto(file), "recipe.jpg");
      return readRecipePhotosAction(form);
    });
  };

  if (read.draft) {
    return <DraftReview read={read} onDiscard={() => setRead({})} />;
  }

  return (
    <div className="space-y-5">
      <div className="relative grid gap-3 sm:grid-cols-3">
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label="Photos of a recipe"
          onChange={(event) => onPhotos(event.target.files)}
        />
        <OptionCard
          icon={Link2}
          tile="bg-sage-soft text-sage-ink"
          title="Paste a link"
          hint="A recipe site or blog"
          pressed={mode === "link"}
          onClick={() => setMode(mode === "link" ? null : "link")}
          disabled={reading !== null}
        />
        <OptionCard
          icon={Camera}
          tile="bg-sky-soft text-sky-ink"
          title="Snap a photo"
          hint="A cookbook page or recipe card"
          onClick={() => photoInput.current?.click()}
          disabled={reading !== null}
        />
        <OptionCard
          icon={MessageSquareText}
          tile="bg-saffron-soft text-saffron-ink"
          title="Paste the recipe"
          hint="From a note, text, or video caption"
          pressed={mode === "text"}
          onClick={() => setMode(mode === "text" ? null : "text")}
          disabled={reading !== null}
        />
      </div>

      {mode === "link" && (
        <form
          className="animate-fade-up space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (link.trim()) run("link", () => readRecipeLink(link));
          }}
        >
          <label htmlFor={linkId} className="text-sm font-medium">
            Recipe link
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              id={linkId}
              type="url"
              inputMode="url"
              autoComplete="off"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://"
              maxLength={2000}
            />
            <Button type="submit" variant="secondary" disabled={!link.trim() || reading !== null}>
              {reading === "link" && <Loader2 className="animate-spin" />}
              Get the recipe
            </Button>
          </div>
        </form>
      )}

      {mode === "text" && (
        <div className="animate-fade-up space-y-3">
          <label htmlFor={textId} className="text-sm font-medium">
            The recipe
          </label>
          <textarea
            id={textId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={7}
            maxLength={20_000}
            placeholder={
              "Grandma's chili\n\n2 cans kidney beans\n1 lb ground beef\n…\n\nBrown the beef, then…"
            }
            className="w-full resize-y rounded-2xl border border-input bg-card px-4 py-3 text-[15px] shadow-xs outline-none placeholder:text-muted-foreground/70 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/10"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!text.trim() || reading !== null}
            onClick={() => run("text", () => readRecipeTextAction(text))}
          >
            {reading === "text" && <Loader2 className="animate-spin" />}
            Read the recipe
          </Button>
        </div>
      )}

      {reading && (
        <div
          role="status"
          className="flex animate-fade-up items-center gap-3 rounded-2xl bg-sky-soft px-4 py-3 text-sm text-sky-ink"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {READING[reading]}
        </div>
      )}
      {read.error && (
        <p role="alert" className="rounded-2xl bg-tomato-soft px-4 py-3 text-sm text-tomato-ink">
          {read.error}
        </p>
      )}
    </div>
  );
}

/** The recipe as read, to check and name before it's saved. */
function DraftReview({ read, onDiscard }: { read: RecipeRead; onDiscard: () => void }) {
  const draft = read.draft!;
  const [title, setTitle] = useState(draft.title);
  const [state, formAction, pending] = useActionState<SaveRecipeState, FormData>(
    saveImportedRecipe,
    {},
  );
  const titleId = useId();

  return (
    <Card className="animate-fade-up overflow-hidden">
      <form action={formAction}>
        <input
          type="hidden"
          name="recipe"
          value={JSON.stringify({ ...draft, title: title.trim() })}
        />
        <div className="p-6">
          <label htmlFor={titleId} className="text-sm font-medium text-muted-foreground">
            Here&apos;s what we read. Check it over, then save it.
          </label>
          <Input
            id={titleId}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            required
            className="mt-3 h-auto py-2 font-display text-2xl font-medium"
          />
          {draft.summary && <p className="mt-3 text-muted-foreground">{draft.summary}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone="saffron">
              <Clock aria-hidden />
              {draft.totalMinutes} min
            </Badge>
            <Badge tone="sky">
              <UsersRound aria-hidden />
              Serves {draft.servings}
            </Badge>
            <Badge tone="sage">
              <ShoppingBasket aria-hidden />
              {draft.ingredients.length} ingredients
            </Badge>
          </div>
          {read.blockedFood && (
            <p className="mt-4 flex items-start gap-2 rounded-2xl bg-tomato-soft px-4 py-3 text-sm text-tomato-ink">
              <Ban aria-hidden className="mt-0.5 size-4 shrink-0" />
              This uses {read.blockedFood}, which you can&apos;t eat, so we won&apos;t put it in
              your plans.
            </p>
          )}

          <div className="mt-6 grid gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
            <div>
              <h3 className="font-display text-lg font-medium">Ingredients</h3>
              <ul className="mt-2 divide-y text-sm">
                {draft.ingredients.map((ingredient, index) => (
                  <li key={index} className="flex justify-between gap-4 py-2">
                    <span className="wrap-anywhere">{sentenceCase(ingredient.name)}</span>
                    <span className="shrink-0 font-medium text-primary tabular-nums">
                      {formatGroceryAmount(ingredient)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-display text-lg font-medium">Steps</h3>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
                {draft.steps.map((step, index) => (
                  <li key={index} className="wrap-anywhere">
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t bg-muted/70 px-6 py-4">
          <Button type="submit" disabled={pending || !title.trim()}>
            {pending && <Loader2 className="animate-spin" />}
            Save to my recipes
          </Button>
          <Button type="button" variant="ghost" onClick={onDiscard} disabled={pending}>
            Start over
          </Button>
          {state.error && !pending && (
            <p role="alert" className="basis-full text-sm text-tomato-ink">
              {state.error}
            </p>
          )}
        </div>
      </form>
    </Card>
  );
}
