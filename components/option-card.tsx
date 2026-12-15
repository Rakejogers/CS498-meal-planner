import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One way to do something, as a tappable card with a tinted icon tile: a
 * title and a short hint. Pressed while its panel is open.
 */
export function OptionCard({
  icon: Icon,
  tile,
  title,
  hint,
  pressed,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  tile: string;
  title: string;
  hint: string;
  pressed?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-2xl border bg-card p-3.5 text-left transition-all outline-none hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-4 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:opacity-60 sm:flex-col sm:items-start sm:p-4",
        pressed && "border-primary bg-accent/50",
      )}
    >
      <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-xl", tile)}>
        <Icon className="size-5" />
      </span>
      <span>
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
