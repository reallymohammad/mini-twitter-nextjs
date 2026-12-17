
import { useTranslations } from "next-intl";
import {
  MessageCircle,
  ShieldCheck,
  Users,
  Sparkles,
} from "lucide-react";

const features = [
  {
    key: "featureFeed",
    icon: Sparkles,
    color: "violet",
  },
  {
    key: "featureMessages",
    icon: MessageCircle,
    color: "blue",
  },
  {
    key: "featurePrivacy",
    icon: ShieldCheck,
    color: "emerald",
  },
  {
    key: "featureCommunity",
    icon: Users,
    color: "pink",
  },
] as const;

export default function FeaturesSection() {
  const t = useTranslations("Landing");

  return (
    <section
      id="features"
      className="border-y border-neutral-100 bg-neutral-50/70 py-24 dark:border-neutral-900 dark:bg-neutral-900/30"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto mb-16 max-w-2xl text-center">
          <span className="text-sm font-bold text-violet-600 dark:text-violet-400">
            WHY PULSE
          </span>
          <h2 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
            {t("featuresTitle")}
          </h2>
          <p className="mt-4 text-neutral-500 dark:text-neutral-400">
            {t("featuresSubtitle")}
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ key, icon: Icon, color }) => (
            <div
              key={key}
              className="group rounded-3xl border border-neutral-200 bg-white p-7 transition-all duration-300 hover:-translate-y-2 hover:border-violet-200 hover:shadow-xl hover:shadow-violet-500/5 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-violet-500/30"
            >
              <div
                className={`mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-${color}-50 text-${color}-600 transition-transform group-hover:scale-110 dark:bg-${color}-500/10 dark:text-${color}-400`}
              >
                <Icon size={23} />
              </div>

              <h3 className="text-lg font-bold">
                {t(`${key}Title`)}
              </h3>

              <p className="mt-3 text-sm leading-7 text-neutral-500 dark:text-neutral-400">
                {t(`${key}Description`)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
