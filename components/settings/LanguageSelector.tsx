
"use client";

import { useTransition } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { locales, type Locale } from "@/lib/i18n/config";
import { usePathname, useRouter } from "@/lib/i18n/navigation";

interface LanguageSelectorProps {
  currentLocale: string;
}

const nativeLanguageNames: Record<Locale, string> = {
  en: "English",
  fa: "فارسی",
};

export default function LanguageSelector({
  currentLocale,
}: LanguageSelectorProps) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("Settings.Language");

  const [isPending, startTransition] = useTransition();

  function changeLanguage(nextLocale: Locale) {
    if (nextLocale === currentLocale || isPending) return;

    startTransition(() => {
      router.replace(pathname, { locale: nextLocale });
    });
  }

  return (
    <div className="space-y-3">
      {locales.map((locale) => {
        const isSelected = locale === currentLocale;

        return (
          <button
            key={locale}
            type="button"
            onClick={() => changeLanguage(locale)}
            disabled={isPending || isSelected}
            aria-pressed={isSelected}
            className={cn(
              "flex w-full items-center justify-between rounded-xl border p-4 text-start transition-colors",
              isSelected
                ? "border-primary bg-primary/5"
                : "border-border hover:bg-muted",
              (isPending || isSelected) && "cursor-default"
            )}
          >
            <span className="flex flex-col items-start gap-1">
              <span className="font-semibold" lang={locale}>
                {nativeLanguageNames[locale]}
              </span>

              <span className="text-xs text-muted-foreground">
                {t(`languageNames.${locale}`)}
              </span>
            </span>

            {isPending && !isSelected ? (
              <LoaderCircle className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : isSelected ? (
              <Check className="h-5 w-5 text-primary" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
