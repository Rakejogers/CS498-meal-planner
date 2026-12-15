import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function GroceriesLoading() {
  return (
    <div>
      <Skeleton className="h-11 w-72 max-w-full rounded-2xl sm:h-13" />
      <Skeleton className="mt-4 h-5 w-96 max-w-full rounded-lg" />
      <Skeleton className="mt-8 h-11 w-80 max-w-full rounded-full" />
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-8">
          {[3, 2].map((rows, section) => (
            <div key={section}>
              <div className="mb-3 flex items-center gap-3">
                <Skeleton className="size-9 rounded-xl" />
                <Skeleton className="h-6 w-32 rounded-lg" />
              </div>
              <Card className="divide-y overflow-hidden">
                {Array.from({ length: rows }, (_, row) => (
                  <div key={row} className="flex items-center gap-4 px-5 py-3">
                    <Skeleton className="size-14 rounded-2xl" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-1/3 rounded-md" />
                      <Skeleton className="h-3.5 w-2/3 rounded-md" />
                    </div>
                    <Skeleton className="h-4 w-14 rounded-md" />
                  </div>
                ))}
              </Card>
            </div>
          ))}
        </div>
        <Card className="hidden p-6 lg:block">
          <Skeleton className="h-5 w-28 rounded-md" />
          <Skeleton className="mt-5 h-10 w-32 rounded-lg" />
          <Skeleton className="mt-6 h-11 w-full rounded-full" />
        </Card>
      </div>
    </div>
  );
}
