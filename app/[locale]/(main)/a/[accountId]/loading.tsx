
export default function SettingsLoading() {
  return (
    <main
      className="min-h-screen bg-background"
      aria-busy="true"
      aria-label="Loading settings"
    >
      <div className="mx-auto max-w-xl px-4 py-8">
        <div className="mb-6 space-y-3">
          <div className="h-10 w-10 animate-pulse rounded-full bg-muted" />
          <div className="h-6 w-36 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-64 animate-pulse rounded-md bg-muted" />
        </div>

        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4"
            >
              <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-28 animate-pulse rounded bg-muted" />
                <div className="h-3 w-44 max-w-full animate-pulse rounded bg-muted" />
              </div>
              <div className="h-4 w-4 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

