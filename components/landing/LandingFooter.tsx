
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import Logo from "@/components/ui/Logo";

export default function LandingFooter() {
  const t = useTranslations("Landing");
  const nav = useTranslations("Nav");

  return (
    <footer
      id="community"
      className="border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"
    >
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
        <div className="flex flex-col items-center justify-between gap-8 sm:flex-row">
          <div className="flex items-center gap-3">
            <Logo size={32} />
            <div>
              <p className="text-lg font-extrabold">Pulse</p>
              <p className="mt-1 text-xs text-neutral-400">
                {t("footerDescription")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-neutral-500">
            <Link href="/login" className="transition-colors hover:text-violet-600">
              {nav("login")}
            </Link>
            <Link href="/signup" className="transition-colors hover:text-violet-600">
              {nav("signup")}
            </Link>
          </div>
        </div>

        <div className="mt-10 border-t border-neutral-100 pt-6 text-center text-xs text-neutral-400 dark:border-neutral-800">
          © {new Date().getFullYear()} Pulse. {t("footerRights")}
        </div>
      </div>
    </footer>
  );
}
