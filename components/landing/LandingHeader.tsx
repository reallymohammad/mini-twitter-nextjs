
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";

import Logo from "@/components/ui/Logo";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";

export default function LandingHeader() {
  const t = useTranslations("Nav");
  const landing = useTranslations("Landing");

  return (
    <header className="sticky top-0 z-50 border-b border-neutral-200/70 bg-white/80 backdrop-blur-xl dark:border-neutral-800/70 dark:bg-neutral-950/80">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={32} />
          <span className="text-xl font-extrabold tracking-tight">
            Pulse<span className="text-violet-600">.</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          <a
            href="#features"
            className="text-sm font-medium text-neutral-500 transition-colors hover:text-neutral-950 dark:hover:text-white"
          >
            {landing("featuresTitle")}
          </a>
          <a
            href="#community"
            className="text-sm font-medium text-neutral-500 transition-colors hover:text-neutral-950 dark:hover:text-white"
          >
            {landing("ctaTitle")}
          </a>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitcher />

          <Link
            href="/login"
            className="hidden rounded-full px-4 py-2.5 text-sm font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 sm:block"
          >
            {t("login")}
          </Link>

          <Link
            href="/signup"
            className="rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/20 transition-all hover:-translate-y-0.5 hover:bg-violet-500 hover:shadow-violet-600/30"
          >
            {t("signup")}
          </Link>
        </div>
      </div>
    </header>
  );
}
