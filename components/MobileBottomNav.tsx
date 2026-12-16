"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Compass,
  Bell,
  Mail,
  User as UserIcon,
  Feather,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { useAuthPrompt } from "@/components/auth/AuthPromptProvider";
import UserMenuWrapper from "@/components/layout/UserMenuWrapper";
interface MobileBottomNavProps {
  locale: string;
  deviceAccountId: string | null;
  user: {
    username: string;
    fullName?: string | null;
    avatarUrl?: string | null;
  } | null;
  unreadDMs?: number;
  unreadNotifications?: number;
}

export default function MobileBottomNav({
  locale,
  deviceAccountId,
  user,
  unreadDMs = 0,
  unreadNotifications = 0,
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const { openAuthPrompt } = useAuthPrompt();

  const isAuthenticated = Boolean(user && deviceAccountId);

  const accountRoot = deviceAccountId
    ? `/${locale}/a/${deviceAccountId}`
    : null;

  const homeHref = accountRoot ?? `/${locale}`;

  const composeHref = accountRoot
    ? `${accountRoot}/compose`
    : null;

  const isInsideChat = Boolean(
    accountRoot &&
      pathname.startsWith(`${accountRoot}/messages/`)
  );

  const isComposePage = Boolean(
    composeHref &&
      (pathname === composeHref ||
        pathname.startsWith(`${composeHref}/`))
  );

  if (isInsideChat || isComposePage) return null;

  const profileHref =
    accountRoot && user
      ? `${accountRoot}/profile/${user.username}`
      : null;

  const navItems = [
    {
      id: "home",
      label: "Home",
      href: homeHref,
      icon: Home,
      requiresAuth: false,
      badge: 0,
    },
    {
      id: "explore",
      label: "Explore",
      href: accountRoot
        ? `${accountRoot}/search`
        : `/${locale}`,
      icon: Compass,
      requiresAuth: false,
      badge: 0,
    },
    {
      id: "notifications",
      label: "Notifications",
      href: accountRoot
        ? `${accountRoot}/notifications`
        : null,
      icon: Bell,
      requiresAuth: true,
      badge: unreadNotifications,
    },
    {
      id: "messages",
      label: "Messages",
      href: accountRoot
        ? `${accountRoot}/messages`
        : null,
      icon: Mail,
      requiresAuth: true,
      badge: unreadDMs,
    },
    {
      id: "profile",
      label: "Profile",
      href: profileHref,
      icon: UserIcon,
      requiresAuth: true,
      badge: 0,
    },
  ];

  function isItemActive(
    id: string,
    href: string | null,
  ) {
    if (!href) return false;

    if (id === "home") {
      return pathname === href;
    }

    return (
      pathname === href ||
      pathname.startsWith(`${href}/`)
    );
  }

  return (
    <>
      {/* دکمه شناور ارسال توییت مخصوص موبایل */}
      {isAuthenticated && composeHref && (
        <Link
          href={composeHref}
          className="md:hidden fixed bottom-20 end-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25 transition-transform active:scale-95 hover:bg-primary/90"
          aria-label="New Tweet"
        >
          <Feather className="h-6 w-6" />
        </Link>
      )}

      {/* نوار ناوبری پایین صفحه */}
      <nav className="md:hidden fixed bottom-0 start-0 end-0 z-30 flex h-16 items-center justify-around border-t border-border bg-background/85 px-1 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = isItemActive(item.id, item.href);
          const hasBadge = item.badge > 0;

          const content = (
            <>
              <div className="relative p-1">
                {hasBadge && (
                  <span className="absolute -top-0.5 -end-1 z-10 flex min-w-4 h-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-black text-white shadow-sm ring-2 ring-background animate-in zoom-in-75">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}

                {item.id === "profile" && user?.avatarUrl ? (
                  <div
                    className={cn(
                      "relative h-6 w-6 rounded-full overflow-hidden border border-border",
                      isActive &&
                        "ring-2 ring-primary ring-offset-1 ring-offset-background"
                    )}
                  >
                    <Image
                      src={user.avatarUrl}
                      alt={user.fullName || user.username}
                      fill
                      sizes="24px"
                      className="object-cover"
                    />
                  </div>
                ) : (
                  <Icon
                    className={cn(
                      "h-6 w-6 transition-transform",
                      isActive && "scale-110 stroke-[2.5]"
                    )}
                  />
                )}

                {isActive && (
                  <span className="absolute -bottom-1 start-1/2 -translate-x-1/2 h-1 w-1 rounded-full bg-primary" />
                )}
              </div>

              <span className="text-[10px] mt-0.5 tracking-tight">
                {item.label}
              </span>
            </>
          );

          const className = cn(
            "flex flex-1 flex-col items-center justify-center py-1 transition-colors text-muted-foreground hover:text-foreground",
            isActive && "text-primary font-semibold"
          );
// منوی پروفایل مخصوص موبایل
if (item.id === "profile" && isAuthenticated) {
  return (
    <div
      key={item.id}
      className={cn(
        className,
        "relative",
        isActive && "text-primary font-semibold",
      )}
    >
      <UserMenuWrapper variant="mobile" />

      {isActive && (
        <span className="absolute bottom-1 start-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-primary" />
      )}
    </div>
  );
}
          if (
            (item.requiresAuth && !isAuthenticated) ||
            !item.href
          ) {
            return (
              <button
                key={item.id}
                type="button"
onClick={() => openAuthPrompt()}
                className={className}
              >
                {content}
              </button>
            );
          }

          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={className}
            >
              {content}
            </Link>
          );
        })}
      </nav>
    </>
  );
}