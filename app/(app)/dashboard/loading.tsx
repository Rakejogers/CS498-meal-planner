import { Skeleton } from "@/components/ui/skeleton";
import { DinnerSkeletons } from "./dinner-cards";

export default function DashboardLoading() {
  return (
    <div>
      <Skeleton className="h-11 w-56 rounded-2xl sm:h-13" />
      {/* The week picker and the week's buttons. */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-12 w-62 rounded-full" />
        <div className="flex gap-3">
          <Skeleton className="h-11 w-36 rounded-full" />
          <Skeleton className="h-11 w-40 rounded-full" />
        </div>
      </div>
      <DinnerSkeletons count={4} />
    </div>
  );
}
