function AvatarSkeletonRow() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="size-9 animate-pulse rounded-full bg-muted shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="h-2.5 w-16 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

interface SessionsStatusProps {
  loading: boolean;
  error: string | null;
}

export default function SessionsStatus({ loading, error }: SessionsStatusProps) {
  if (loading) {
    return (
      <div className="bg-background py-1">
        <AvatarSkeletonRow />
      </div>
    );
  }

  if (error) {
    return (
      <p className="bg-background px-4 py-3 text-sm text-destructive">
        {error}
      </p>
    );
  }

  return null;
}
