
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Heart,
  MessageCircle,
  Repeat2,
  Sparkles,
} from "lucide-react";

export default function HeroSection() {
  const t = useTranslations("Landing");

  return (
    <section className="relative isolate overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-violet-500/10 blur-3xl" />
        <div className="absolute -right-40 top-20 h-96 w-96 rounded-full bg-fuchsia-500/10 blur-3xl" />
      </div>

      <div className="mx-auto grid min-h-[680px] max-w-7xl items-center gap-16 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:py-24">
        <div className="flex max-w-xl flex-col items-center text-center lg:items-start lg:text-start">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-4 py-2 text-xs font-semibold text-violet-700 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300">
            <Sparkles size={14} />
            {t("badge")}
          </div>

          <h1 className="text-5xl font-black leading-[1.12] tracking-tight sm:text-6xl lg:text-7xl">
            {t("headline")}
          </h1>

          <p className="mt-7 max-w-lg text-base leading-8 text-neutral-500 dark:text-neutral-400 sm:text-lg">
            {t("sub")}
          </p>

          <div className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link
              href="/signup"
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-violet-600 px-8 py-4 font-bold text-white shadow-xl shadow-violet-600/20 transition-all hover:-translate-y-1 hover:bg-violet-500"
            >
              {t("signup")}
              <ArrowRight size={18} className="transition-transform group-hover:translate-x-1 rtl:rotate-180" />
            </Link>

            <a
              href="#features"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-neutral-200 px-8 py-4 font-semibold transition-colors hover:bg-neutral-100 dark:border-neutral-800 dark:hover:bg-neutral-900"
            >
              {t("explore")}
              <ArrowUpRight size={17} />
            </a>
          </div>

          <p className="mt-6 text-xs text-neutral-400">{t("legal")}</p>
        </div>

        <div className="relative mx-auto w-full max-w-[520px]">
          <div className="absolute -inset-8 rounded-[3rem] bg-gradient-to-br from-violet-500/20 via-fuchsia-500/10 to-transparent blur-3xl" />

          <div className="relative rotate-1 rounded-[2rem] border border-neutral-200 bg-white p-4 shadow-2xl shadow-violet-500/10 transition-transform duration-500 hover:rotate-0 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-xl bg-violet-600" />
                <span className="font-extrabold">Pulse</span>
              </div>
              <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-600 dark:bg-green-500/10 dark:text-green-400">
                {t("badge")}
              </span>
            </div>

            <div className="mb-5 border-b border-neutral-100 pb-4 dark:border-neutral-800">
              <div className="flex gap-3">
                <div className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-500" />
                <div className="flex-1">
                  <div className="mb-2 flex items-center gap-2">
                    <div className="h-3 w-24 rounded-full bg-neutral-800 dark:bg-neutral-200" />
                    <div className="h-2 w-12 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-2 w-full rounded-full bg-neutral-100 dark:bg-neutral-800" />
                    <div className="h-2 w-4/5 rounded-full bg-neutral-100 dark:bg-neutral-800" />
                  </div>

                  <div className="mt-5 flex items-center gap-7 text-neutral-400">
                    <span className="flex items-center gap-2">
                      <Heart size={17} />
                      <span className="text-xs">128</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <MessageCircle size={17} />
                      <span className="text-xs">24</span>
                    </span>
                    <Repeat2 size={17} />
                  </div>
                </div>
              </div>
            </div>

            <div className="mb-5 rounded-2xl bg-neutral-50 p-4 dark:bg-neutral-800/60">
              <div className="mb-3 flex items-center gap-3">
                <div className="h-9 w-9 rounded-full bg-gradient-to-br from-orange-400 to-pink-500" />
                <div className="space-y-2">
                  <div className="h-2.5 w-20 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                  <div className="h-2 w-12 rounded-full bg-neutral-200 dark:bg-neutral-700" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="h-2 w-full rounded-full bg-neutral-200 dark:bg-neutral-700" />
                <div className="h-2 w-3/4 rounded-full bg-neutral-200 dark:bg-neutral-700" />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-violet-100 bg-violet-50/70 p-4 dark:border-violet-500/10 dark:bg-violet-500/5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-600 text-white">
                  <MessageCircle size={19} />
                </div>
                <div>
                  <p className="text-sm font-bold">Pulse Messages</p>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    Real-time conversations
                  </p>
                </div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-green-500 ring-4 ring-green-500/10" />
            </div>
          </div>

          <div className="absolute -bottom-7 -left-5 hidden animate-bounce rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900 sm:block">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-pink-100 text-pink-600 dark:bg-pink-500/10 dark:text-pink-400">
                <Heart size={20} fill="currentColor" />
              </div>
              <div>
                <p className="text-sm font-bold">Stay connected</p>
                <p className="text-xs text-neutral-400">Every moment matters</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
