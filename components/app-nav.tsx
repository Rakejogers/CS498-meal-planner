"use client";

import { BookOpen, CalendarDays, Refrigerator, ShoppingBasket } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function AppNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto">
      {[
        { href: "/dashboard", label: "Your week", icon: CalendarDays },
        { href: "/recipes", label: "Recipes", icon: BookOpen },
        { href: "/pantry", label: "Pantry", icon: Refrigerator },
        { href: "/groceries", label: "Groceries", icon: ShoppingBasket },
      ].map(({ href, label, icon: Icon }) => {
        // A recipe's own page still counts as the cookbook.
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "inline-flex h-10 flex-auto items-center justify-center gap-2 rounded-full px-2 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-4 focus-visible:ring-ring/20 sm:flex-none sm:px-4",
              current
                ? "bg-accent text-primary"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            {/* Four tabs fit a phone's width only as words. */}
            <Icon className="hidden size-4 sm:block" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
