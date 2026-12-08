
"use client";

import { useEffect, useId } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

type Props = {
  open: boolean;
  onClose: () => void;
  returnTo: string;
};

export default function AuthPromptDialog({
  open,
  onClose,
  returnTo,
}: Props) {
  const t = useTranslations("auth.prompt");
  const locale = useLocale();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onClose]);

  if (!open) return null;

  const next = encodeURIComponent(returnTo);
  const signupHref = `/${locale}/signup?next=${next}`;
  const loginHref = `/${locale}/login?next=${next}`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t("close")}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/50"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="absolute end-3 top-3 rounded-full px-2 py-1 text-muted-foreground hover:bg-muted"
        >
          ×
        </button>

        <h2
          id={titleId}
          className="pe-8 text-xl font-bold"
        >
          {t("title")}
        </h2>

        <p className="mt-2 text-sm text-muted-foreground">
          {t("description")}
        </p>

        <div className="mt-6 grid gap-3">
          <Link
            href={signupHref}
            onClick={onClose}
            className="rounded-full bg-primary px-4 py-2.5 text-center text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            {t("signUp")}
          </Link>

          <Link
            href={loginHref}
            onClick={onClose}
            className="rounded-full border border-border px-4 py-2.5 text-center text-sm font-semibold hover:bg-muted"
          >
            {t("signIn")}
          </Link>
        </div>
      </section>
    </div>
  );
}
