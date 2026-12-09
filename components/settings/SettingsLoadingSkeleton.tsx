
type SettingsLoadingSkeletonProps = {
  variant: "privacy" | "language" | "sessions";
};

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-muted ${className}`}
    />
  );
}

function HeaderSkeleton() {
  return (
    <header className="mb-6">
      <Skeleton className="mb-4 h-10 w-10 rounded-full" />
      <Skeleton className="mb-3 h-10 w-10 rounded-full" />
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-2 h-4 w-64 max-w-full" />
    </header>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4">
      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-32 max-w-full" />
        <Skeleton className="h-3 w-48 max-w-full" />
      </div>
      <Skeleton className="h-4 w-4 shrink-0" />
    </div>
  );
}

function PrivacySkeleton() {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-muted/40 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-52 max-w-full" />
          </div>
          <Skeleton className="h-6 w-11 rounded-full" />
        </div>
      </div>
      <RowSkeleton />
      <RowSkeleton />
    </div>
  );
}

function LanguageSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2].map((item) => (
        <div
          key={item}
          className="flex items-center justify-between rounded-xl border border-border p-4"
        >
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-5 w-5 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function SessionsSkeleton() {
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <Skeleton className="h-5 w-36" />
        <RowSkeleton />
        <RowSkeleton />
      </section>

      <section className="space-y-3">
        <Skeleton className="h-5 w-40" />
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </section>
    </div>
  );
}

export default function SettingsLoadingSkeleton({
  variant,
}: SettingsLoadingSkeletonProps) {
  return (
    <main
      className="min-h-screen bg-background"
      aria-busy="true"
    >
      <div className="mx-auto max-w-xl px-4 py-8">
        <HeaderSkeleton />

        {variant === "privacy" && <PrivacySkeleton />}
        {variant === "language" && <LanguageSkeleton />}
        {variant === "sessions" && <SessionsSkeleton />}
      </div>
    </main>
  );
}
