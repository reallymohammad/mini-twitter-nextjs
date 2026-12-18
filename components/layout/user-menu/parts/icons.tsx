export function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] fill-primary shrink-0">
      <path d="M9.6 16.6L4.5 11.5l1.4-1.4 3.7 3.7 8.5-8.5 1.4 1.4z" />
    </svg>
  );
}

export function PlusAvatarIcon() {
  return (
    <div className="flex size-9 items-center justify-center rounded-full border border-dashed border-border shrink-0">
      <svg viewBox="0 0 24 24" className="size-4 fill-muted-foreground">
        <path
          d="M12 4v16m-8-8h16"
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-muted-foreground">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}

export function SpinnerIcon() {
  return (
    <svg
      className="size-5 shrink-0 animate-spin text-primary"
      viewBox="0 0 24 24"
      fill="none"
      aria-label="Switching account"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="3"
        className="opacity-25"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
