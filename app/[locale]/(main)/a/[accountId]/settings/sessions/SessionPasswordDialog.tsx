
"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, LockKeyhole, X } from "lucide-react";
import { useTranslations } from "next-intl";

interface SessionPasswordDialogProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: (password: string) => Promise<void>;
  onCancel: () => void;
}

export default function SessionPasswordDialog({
  open,
  busy,
  error,
  onConfirm,
  onCancel,
}: SessionPasswordDialogProps) {
  const t = useTranslations("Settings.Sessions");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (open) {
      setPassword("");
    }
  }, [open]);

  if (!open) {
    return null;
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (busy || password.length === 0) {
      return;
    }

    await onConfirm(password);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !busy
        ) {
          onCancel();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-password-title"
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <LockKeyhole size={21} />
            </div>

            <h2
              id="session-password-title"
              className="font-bold"
            >
              {t("confirmSessionRevocationTitle")}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={t("cancel")}
            className="rounded-lg p-2 text-muted-foreground hover:bg-muted disabled:opacity-50"
          >
            <X size={19} />
          </button>
        </div>

        <p className="mb-5 text-sm leading-6 text-muted-foreground">
          {t("confirmSessionRevocationDescription")}
        </p>
{error && (
  <p
    role="alert"
    aria-live="assertive"
    className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
  >
    {error}
  </p>
)}
        <form onSubmit={handleSubmit}>
          <label
            htmlFor="session-confirmation-password"
            className="mb-2 block text-sm font-medium"
          >
            {t("currentAccountPassword")}
          </label>

          <input
            id="session-confirmation-password"
            type="password"
            value={password}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            autoComplete="current-password"
            autoFocus
            disabled={busy}
            required
            className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          />

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="min-h-11 rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              {t("cancel")}
            </button>

            <button
              type="submit"
              disabled={busy || password.length === 0}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && (
                <LoaderCircle
                  size={16}
                  className="animate-spin"
                />
              )}

              {t("confirmRevoke")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
