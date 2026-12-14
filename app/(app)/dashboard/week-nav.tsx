import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatWeekRange } from "@/lib/meal-plan";
import { cn } from "@/lib/utils";

const weekHref = (weekStart: string) => `/dashboard?week=${weekStart}`;

/** "This week", "Next week", "Last week", or null for weeks further away. */
export function relativeWeekName(offset: number) {
  if (offset === 0) return "This week";
  if (offset === 1) return "Next week";
  if (offset === -1) return "Last week";
  return null;
}

/**
 * Steps between weeks: back through past plans, forward as far as next week.
 * Off this week, a link jumps straight back to it.
 */
export function WeekNav({
  weekStart,
  offset,
  thisWeek,
  previous,
  next,
}: {
  weekStart: string;
  /** Weeks from this one: 0 is this week, -1 last week. */
  offset: number;
  thisWeek: string;
  previous: string | null;
  next: string | null;
}) {
  const name = relativeWeekName(offset);
  const range = formatWeekRange(weekStart);

  return (
    <nav aria-label="Weeks" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-1 rounded-full border bg-card p-1 shadow-xs">
        <WeekArrow direction="previous" week={previous} />
        <p aria-live="polite" className="w-36 text-center sm:w-40">
          <span className="block font-display text-lg leading-tight font-medium">
            {name ?? range}
          </span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {name ? range : `${-offset} weeks ago`}
          </span>
        </p>
        <WeekArrow direction="next" week={next} />
      </div>
      {offset !== 0 && (
        <Link
          href={weekHref(thisWeek)}
          scroll={false}
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
        >
          Back to this week
        </Link>
      )}
    </nav>
  );
}

function WeekArrow({ direction, week }: { direction: "previous" | "next"; week: string | null }) {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  const label = direction === "previous" ? "Previous week" : "Next week";
  const className = cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-9");

  if (!week) {
    return (
      <span
        aria-hidden
        title={direction === "next" ? "You can plan up to a week ahead." : undefined}
        className={cn(className, "cursor-default text-muted-foreground/40 hover:bg-transparent")}
      >
        <Icon />
      </span>
    );
  }
  return (
    // Prefetched in full, so switching weeks is instant.
    <Link href={weekHref(week)} prefetch scroll={false} aria-label={label} className={className}>
      <Icon aria-hidden />
    </Link>
  );
}
