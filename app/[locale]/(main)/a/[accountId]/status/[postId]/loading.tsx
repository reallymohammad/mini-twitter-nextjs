export default function Loading() {
  return (
    <div className="flex min-h-screen w-full max-w-2xl flex-col border-r border-border">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center gap-6 border-b border-border bg-background/80 p-3 backdrop-blur-md">
        <div className="h-9 w-9 animate-pulse rounded-full bg-muted" />
        <div className="h-6 w-24 animate-pulse rounded-md bg-muted" />
      </div>

      {/* Post Skeleton */}
      <div className="border-b border-border p-4">
        <div className="flex gap-3">
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-muted" />

          <div className="flex-1 space-y-3">
            <div className="flex gap-2">
              <div className="h-4 w-28 animate-pulse rounded bg-muted" />
              <div className="h-4 w-20 animate-pulse rounded bg-muted" />
            </div>

            <div className="h-4 w-full animate-pulse rounded bg-muted" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />

            <div className="mt-4 h-56 w-full animate-pulse rounded-xl bg-muted" />

            <div className="flex justify-between pt-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  className="h-5 w-10 animate-pulse rounded bg-muted"
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Replies Skeleton */}
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={index}
          className="border-b border-border p-4"
        >
          <div className="flex gap-3">
            <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-muted" />

            <div className="flex-1 space-y-3">
              <div className="h-4 w-32 animate-pulse rounded bg-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
              <div className="h-4 w-3/5 animate-pulse rounded bg-muted" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}