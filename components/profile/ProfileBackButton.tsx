//components\profile\ProfileBackButton.tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";

interface ProfileBackButtonProps {
  locale: string;
  isOwner: boolean;
  accountId?: string;
}

function getValidBackPath(
  from: string | null,
  locale: string,
  accountId?: string,
): string | null {
  if (
    !from ||
    !from.startsWith("/") ||
    from.startsWith("//") ||
    from.includes("\\") ||
    /[\u0000-\u0020\u007f]/.test(from) ||
    /%(?![0-9a-fA-F]{2})/.test(from)
  ) {
    return null;
  }

  try {
    const rawPathname = from.split(/[?#]/, 1)[0];

    if (!rawPathname.startsWith("/") || rawPathname.startsWith("//")) {
      return null;
    }

    const rawSegments = rawPathname.slice(1).split("/");

    if (rawSegments.some((segment) => !segment)) {
      return null;
    }

    const decodedRawSegments = rawSegments.map(decodeURIComponent);

    if (
      decodedRawSegments.some(
        (segment) =>
          segment === "." ||
          segment === ".." ||
          segment.includes("/") ||
          segment.includes("\\") ||
          /[\u0000-\u001f\u007f]/.test(segment),
      )
    ) {
      return null;
    }

    const destination = new URL(from, "http://internal.local");

    if (destination.origin !== "http://internal.local") {
      return null;
    }

    const segments = destination.pathname
      .split("/")
      .filter(Boolean)
      .map(decodeURIComponent);

    if (segments[0] !== locale) {
      return null;
    }

    // Public follower/following routes
    const isPublicFollowList =
      segments.length === 3 &&
      Boolean(segments[1]) &&
      (segments[2] === "followers" ||
        segments[2] === "following");

    // Legacy public navigation routes
    const isPublicSearch =
      segments.length === 2 &&
      segments[1] === "search";

    const isPublicMessages =
      segments.length === 2 &&
      segments[1] === "messages";

    const isPublicConversation =
      segments.length === 3 &&
      segments[1] === "messages" &&
      Boolean(segments[2]);

    // Account-scoped routes
    const isAccountSearch =
      Boolean(accountId) &&
      segments.length === 4 &&
      segments[1] === "a" &&
      segments[2] === accountId &&
      segments[3] === "search";

    const isAccountMessages =
      Boolean(accountId) &&
      segments.length === 4 &&
      segments[1] === "a" &&
      segments[2] === accountId &&
      segments[3] === "messages";

    const isAccountConversation =
      Boolean(accountId) &&
      segments.length === 5 &&
      segments[1] === "a" &&
      segments[2] === accountId &&
      segments[3] === "messages" &&
      Boolean(segments[4]);

   const isAccountProfileFollowList =
  Boolean(accountId) &&
  segments.length === 6 &&
  segments[1] === "a" &&
  segments[2] === accountId &&
  segments[3] === "profile" &&
  Boolean(segments[4]) &&
  (segments[5] === "followers" ||
    segments[5] === "following");

    const isAllowed =
  isPublicFollowList ||
  isPublicSearch ||
  isPublicMessages ||
  isPublicConversation ||
  isAccountSearch ||
  isAccountMessages ||
  isAccountConversation ||
  isAccountProfileFollowList;

    if (!isAllowed) {
      return null;
    }

    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

export default function ProfileBackButton({
  locale,
  isOwner,
  accountId,
}: ProfileBackButtonProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("profile");

  const fromPath = getValidBackPath(
    searchParams.get("from"),
    locale,
    accountId,
  );

  if (isOwner || !fromPath) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => router.replace(fromPath)}
      aria-label={t("back")}
      title={t("back")}
      className="-ms-2 me-4 rounded-full p-2 transition-colors hover:bg-muted"
    >
      <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
    </button>
  );
}
