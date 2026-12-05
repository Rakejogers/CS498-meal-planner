import {
  Beef,
  Carrot,
  Croissant,
  Leaf,
  Milk,
  Package,
  ShoppingBasket,
  Snowflake,
  type LucideIcon,
} from "lucide-react";
import type { Aisle } from "@/lib/meal-plan";
import { cn } from "@/lib/utils";

/** An icon and food tone for each store aisle, shared by the grocery list and pantry. */
export const AISLE_LOOKS: Record<Aisle, { icon: LucideIcon; tile: string }> = {
  produce: { icon: Carrot, tile: "bg-sage-soft text-sage-ink" },
  "meat-seafood": { icon: Beef, tile: "bg-tomato-soft text-tomato-ink" },
  "dairy-eggs": { icon: Milk, tile: "bg-sky-soft text-sky-ink" },
  bakery: { icon: Croissant, tile: "bg-saffron-soft text-saffron-ink" },
  pantry: { icon: Package, tile: "bg-saffron-soft text-saffron-ink" },
  spices: { icon: Leaf, tile: "bg-plum-soft text-plum-ink" },
  frozen: { icon: Snowflake, tile: "bg-sky-soft text-sky-ink" },
  other: { icon: ShoppingBasket, tile: "bg-secondary text-foreground" },
};

/** A decorative aisle icon tile. The aisle's name should sit next to it. */
export function AisleTile({ aisle, className }: { aisle: Aisle; className?: string }) {
  const { icon: Icon, tile } = AISLE_LOOKS[aisle];
  return (
    <span aria-hidden className={cn("grid size-9 place-items-center rounded-xl", tile, className)}>
      <Icon className="size-4.5" />
    </span>
  );
}
