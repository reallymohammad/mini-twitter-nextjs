
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  Home,
  Compass,
  Bell,
  User,
  Bookmark,
  Feather,
  Mail,
  Settings,
} from "lucide-react";

import { cn } from "@/lib/utils";
import UserMenuWrapper from "./UserMenuWrapper";
import { useAuthPrompt } from "@/components/auth/AuthPromptProvider";

interface LeftSidebarProps {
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

export default function LeftSidebar({
  locale,
  deviceAccountId,
  user,
  unreadDMs = 0,
  unreadNotifications = 0,
}: LeftSidebarProps) {
  const pathname = usePathname();
  const { openAuthPrompt } = useAuthPrompt();

  const isAuthenticated = Boolean(user && deviceAccountId);

  const accountRoot = deviceAccountId
    ? `/${locale}/a/${deviceAccountId}`
    : null;

  const homeHref = accountRoot ?? `/${locale}`;

  const navItems = [
    {
      id: "home",
      icon: Home,
      label: "Home",
      href: homeHref,
      requiresAuth: false,
      badge: 0,
    },
    {
      id: "explore",
      icon: Compass,
      label: "Explore",
      href: accountRoot
        ? `${accountRoot}/search`
        : `/${locale}`,
      requiresAuth: false,
      badge: 0,
    },
    {
      id: "notifications",
      icon: Bell,
      label: "Notifications",
      href: accountRoot
        ? `${accountRoot}/notifications`
        : null,
      requiresAuth: true,
      badge: unreadNotifications,
    },
    {
      id: "messages",
      icon: Mail,
      label: "Messages",
      href: accountRoot
        ? `${accountRoot}/messages`
        : null,
      requiresAuth: true,
      badge: unreadDMs,
    },
    {
      id: "bookmarks",
      icon: Bookmark,
      label: "Bookmarks",
      href: accountRoot
        ? `${accountRoot}/bookmarks`
        : null,
      requiresAuth: true,
      badge: 0,
    },
    {
      id: "profile",
      icon: User,
      label: "Profile",
      href:
        accountRoot && user
          ? `${accountRoot}/profile/${user.username}`
          : null,
      requiresAuth: true,
      badge: 0,
    },
  ];

  const settingsHref = accountRoot
    ? `${accountRoot}/settings`
    : null;

  const isSettingsActive = Boolean(
    settingsHref &&
      (pathname === settingsHref ||
        pathname.startsWith(`${settingsHref}/`)),
  );

  function handleProtectedClick() {
    openAuthPrompt();
  }

  function isItemActive(
    id: string,
    href: string | null,
  ) {
    if (!href) return false;

    if (id === "home") {
      return pathname === href;
    }

    if (id === "explore") {
      return pathname === href ||
        pathname.startsWith(`${href}/`);
    }

    return (
      pathname === href ||
      pathname.startsWith(`${href}/`)
    );
  }

  return (
    <aside className="sticky top-0 flex h-full max-h-screen flex-col space-y-2 p-3 lg:p-4">
      {/* Logo */}
      <div className="mb-2 p-3">
        <Link href={homeHref} className="inline-block">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 transition hover:bg-primary/20">
            <Feather className="h-6 w-6 text-primary" />
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const hasAccess =
            !item.requiresAuth || isAuthenticated;

          const active = isItemActive(
            item.id,
            item.href,
          );

          const hasBadge = item.badge > 0;

          const className = cn(
            "flex w-full items-center gap-4 rounded-full px-4 py-3 text-start text-neutral-300 transition-colors hover:bg-accent/80 hover:text-white",
            active && "bg-accent/40 font-bold text-white",
          );

          const content = (
            <>
              <div className="relative flex shrink-0 items-center justify-center">
                <Icon className="h-6 w-6" />

                {hasBadge && (
                  <span className="absolute -right-2 -top-1.5 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white shadow ring-2 ring-background animate-in zoom-in-75">
                    {item.badge > 99
                      ? "99+"
                      : item.badge}
                  </span>
                )}
              </div>

              <span className="hidden text-xl lg:inline">
                {item.label}
              </span>
            </>
          );

          if (!hasAccess || !item.href) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={handleProtectedClick}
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
              aria-current={active ? "page" : undefined}
              className={className}
            >
              {content}
            </Link>
          );
        })}
      </nav>

      {/* Compose */}
      <div className="relative z-0 my-2">
        {isAuthenticated && accountRoot ? (
          <Link
            href={`${accountRoot}/compose`}
            className="flex w-full items-center justify-center rounded-full bg-primary py-3 text-base font-bold text-primary-foreground shadow-md transition-colors hover:bg-primary/90 lg:text-lg"
          >
            <span className="hidden lg:inline">
              Tweet
            </span>
            <Feather className="h-5 w-5 lg:hidden" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleProtectedClick}
            className="flex w-full items-center justify-center rounded-full bg-primary py-3 text-base font-bold text-primary-foreground shadow-md transition-colors hover:bg-primary/90 lg:text-lg"
          >
            <span className="hidden lg:inline">
              Tweet
            </span>
            <Feather className="h-5 w-5 lg:hidden" />
          </button>
        )}
      </div>

      {/* Settings and User Menu */}
      {isAuthenticated && user && settingsHref && (
        <div className="space-y-2 border-t border-border pt-3">
          <Link
            href={settingsHref}
            aria-current={
              isSettingsActive ? "page" : undefined
            }
            className={cn(
              "flex items-center gap-4 rounded-full px-4 py-3 text-neutral-300 transition-colors hover:bg-accent/80 hover:text-white",
              isSettingsActive &&
                "bg-accent/40 font-bold text-white",
            )}
          >
            <Settings
              className="h-6 w-6 shrink-0"
              aria-hidden="true"
            />
            <span className="hidden text-xl lg:inline">
              Settings
            </span>
          </Link>

          <UserMenuWrapper />
        </div>
      )}
    </aside>
  );
}
