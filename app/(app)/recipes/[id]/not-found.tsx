import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function RecipeNotFound() {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <h1 className="font-display text-3xl font-medium">We couldn&apos;t find that recipe.</h1>
      <p className="mt-4 text-muted-foreground">It may have been removed from your recipes.</p>
      <Link href="/recipes" className={buttonVariants({ className: "mt-6" })}>
        Back to your recipes <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}
