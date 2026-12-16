"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { createPortal } from "react-dom";
import LogoutConfirmDialog from "./LogoutConfirmDialog";
import {
  User,
  Bookmark,
  Settings,
  X,
  ChevronDown,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type SessionUser = {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  slot: string;
  isActive: boolean;
};

type InitialUser = {
  username: string;
  avatarUrl?: string | null;
  fullName: string;
  followersCount: number;
  followingCount: number;
};

interface UserMenuProps {
  initialUser: InitialUser;
  activeSessionId: string | null;
  deviceAccountId: string;
  variant?: "desktop" | "mobile";
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] fill-primary shrink-0">
      <path d="M9.6 16.6L4.5 11.5l1.4-1.4 3.7 3.7 8.5-8.5 1.4 1.4z" />
    </svg>
  );
}

function PlusAvatarIcon() {
  return (
    <div className="flex size-9 items-center justify-center rounded-full border border-dashed border-border shrink-0">
      <svg viewBox="0 0 24 24" className="size-4 fill-muted-foreground">
        <path
          d="M12 4v16m-8-8h16"
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function AvatarSkeletonRow() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="size-9 animate-pulse rounded-full bg-muted shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="h-2.5 w-16 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}

function UserAvatar({
  avatarUrl,
}: {
  avatarUrl: string | null | undefined;
}) {
  if (avatarUrl) {
    return (
      <Image
        src={avatarUrl}
        alt=""
        width={36}
        height={36}
        className="shrink-0 rounded-full object-cover"
      />
    );
  }

  return <div className="size-9 shrink-0 rounded-full bg-muted" />;
}

export default function UserMenu({
  initialUser,
  activeSessionId,
  deviceAccountId,
  variant = "desktop",
}: UserMenuProps) {
  const [sessions, setSessions] = useState<SessionUser[]>([]);
  const [open, setOpen] = useState(false);
  const [drawerEntered, setDrawerEntered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [signoutLoading, setSignoutLoading] = useState(false);
  const [signoutError, setSignoutError] = useState<string | null>(null);
  const [switchingSessionId, setSwitchingSessionId] = useState<string | null>(
    null,
  );
  const [accountsExpanded, setAccountsExpanded] = useState(false);

  const sessionsRequestRef = useRef<AbortController | null>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [triggerUser, setTriggerUser] = useState({
    username: initialUser.username,
    fullName: initialUser.fullName,
    avatarUrl: initialUser.avatarUrl ?? null,
    followersCount: initialUser.followersCount,
    followingCount: initialUser.followingCount,
  });

  const [coords, setCoords] = useState<{
    bottom: number;
    left: number;
    width: number;
  } | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("userMenu");

  const otherUsers = sessions.filter(
    (session) => session.id !== activeSessionId,
  );

  const close = useCallback(() => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }

    if (variant !== "mobile") {
      setOpen(false);
      return;
    }

    setDrawerEntered(false);

    closeTimeoutRef.current = setTimeout(() => {
      setOpen(false);
      closeTimeoutRef.current = null;
    }, 220);
  }, [variant]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    return () => {
      sessionsRequestRef.current?.abort();

      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setTriggerUser({
      username: initialUser.username,
      fullName: initialUser.fullName,
      avatarUrl: initialUser.avatarUrl ?? null,
      followersCount: initialUser.followersCount,
      followingCount: initialUser.followingCount,
    });
  }, [
    initialUser.username,
    initialUser.fullName,
    initialUser.avatarUrl,
    initialUser.followersCount,
    initialUser.followingCount,
  ]);

  // Desktop dropdown positioning
  useEffect(() => {
    if (!open) return;

    const updateCoords = () => {
      if (variant === "mobile") return;

      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      setCoords({
        bottom: window.innerHeight - rect.top + 8,
        left: rect.left,
        width: rect.width,
      });
    };

    updateCoords();

    window.addEventListener("resize", updateCoords);
    window.addEventListener("scroll", updateCoords, true);

    return () => {
      window.removeEventListener("resize", updateCoords);
      window.removeEventListener("scroll", updateCoords, true);
    };
  }, [open, variant]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        !triggerRef.current?.contains(e.target as Node)
      ) {
        close();
      }
    }

    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        close();
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, close]);

  async function fetchSessions() {
    sessionsRequestRef.current?.abort();

    const controller = new AbortController();
    sessionsRequestRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/sessions", {
        cache: "no-store",
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(t("loadError"));
      }

      const data = await res.json();

      if (controller.signal.aborted) return;

      const receivedSessions: SessionUser[] = Array.isArray(data.sessions)
        ? data.sessions
        : [];

      // هر Slot فقط یک اکانت داشته باشد.
      const uniqueSessions = Array.from(
        new Map(
          receivedSessions.map((session) => [session.slot, session]),
        ).values(),
      );

      setSessions(uniqueSessions);
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error("Failed to load account sessions:", error);
      setError(t("loadError"));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  function handleOpen() {
    if (switchingSessionId || signoutLoading) return;

    const next = !open;

    if (next) {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
        closeTimeoutRef.current = null;
      }

      setOpen(true);

      if (variant === "mobile") {
        setDrawerEntered(false);

        requestAnimationFrame(() => {
          setDrawerEntered(true);
        });
      }

      void fetchSessions();
    } else {
      close();
      sessionsRequestRef.current?.abort();
      setLoading(false);
    }
  }

  async function handleSwitch(sessionId: string) {
    if (switchingSessionId || signoutLoading) return;

    const targetUser = sessions.find(
      (session) => session.id === sessionId,
    );

    if (!targetUser?.slot) {
      setError("Account slot not found.");
      return;
    }

    setSwitchingSessionId(sessionId);
    setError(null);

    try {
      const res = await fetch("/api/auth/switch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          slot: targetUser.slot,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.deviceAccountId) {
        throw new Error(
          data.error || "Failed to switch account.",
        );
      }

      setOpen(false);

      window.location.assign(
        `/${locale}/a/${data.deviceAccountId}/profile/${targetUser.username}`,
      );
    } catch (error) {
      console.error("Account switch failed:", error);

      setError(
        error instanceof Error
          ? error.message
          : "Failed to switch account.",
      );

      setSwitchingSessionId(null);
    }
  }

  const handleSignout = async () => {
    if (signoutLoading) return;

    if (!activeSessionId) {
      setSignoutError(t("logoutSessionMissing"));
      return;
    }

    setSignoutLoading(true);
    setSignoutError(null);

    try {
      const res = await fetch("/api/auth/signout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: activeSessionId,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || t("logoutError"));
      }

      close();
      setLogoutDialogOpen(false);
      setSessions([]);

      if (data.switched && data.deviceAccountId) {
        window.location.assign(
          `/${locale}/a/${data.deviceAccountId}`,
        );
        return;
      }

      window.location.assign(`/${locale}/login`);
    } catch (error) {
      console.error("Signout failed:", error);

      setSignoutError(
        error instanceof Error
          ? error.message
          : t("logoutError"),
      );
    } finally {
      setSignoutLoading(false);
    }
  };

  return (
    <div className="relative">
      {/* Trigger */}
      {variant === "mobile" ? (
        <div className="flex flex-col items-center justify-center">
          <button
            ref={triggerRef}
            type="button"
            disabled={switchingSessionId !== null || signoutLoading}
            aria-busy={switchingSessionId !== null}
            aria-label="Open profile menu"
            onClick={handleOpen}
            aria-haspopup="menu"
            aria-expanded={open}
            className="flex h-8 w-8 items-center justify-center rounded-full transition-opacity hover:opacity-80 disabled:opacity-50"
          >
            <div
              className={cn(
                "relative h-7 w-7 overflow-hidden rounded-full border border-border",
                open && "ring-2 ring-primary ring-offset-1 ring-offset-background",
              )}
            >
              {triggerUser.avatarUrl ? (
                <Image
                  src={triggerUser.avatarUrl}
                  alt=""
                  fill
                  sizes="28px"
                  className="object-cover"
                />
              ) : (
                <div className="h-full w-full bg-muted" />
              )}
            </div>
          </button>

          <span
            className={cn(
              "mt-0.5 text-[10px] tracking-tight",
              open ? "text-primary" : "text-muted-foreground",
            )}
          >
            Profile
          </span>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={switchingSessionId !== null || signoutLoading}
          aria-busy={switchingSessionId !== null}
          onClick={handleOpen}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex w-full min-w-0 items-center gap-3 rounded-full px-3 py-2 text-start transition-colors hover:bg-muted"
        >
          <UserAvatar avatarUrl={triggerUser.avatarUrl} />

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold leading-tight">
              {triggerUser.fullName}
            </p>

            <p className="truncate text-xs text-muted-foreground">
              @{triggerUser.username}
            </p>
          </div>

          <svg
            viewBox="0 0 24 24"
            className="size-4 shrink-0 fill-muted-foreground"
          >
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
      )}

      {/* Portal */}
      {mounted &&
        open &&
        (variant === "mobile" || coords) &&
        createPortal(
          <>
            {/* Mobile Drawer backdrop */}
            {variant === "mobile" && (
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={close}
                className={cn(
                  "fixed inset-0 bg-black/50 transition-opacity duration-200 ease-out",
                  drawerEntered ? "opacity-100" : "opacity-0",
                )}
                style={{ zIndex: 9998 }}
              />
            )}

            <div
              ref={menuRef}
              role="menu"
              style={
                variant === "mobile"
                  ? {
                      position: "fixed",
                      top: 0,
                      left: 0,
                      bottom: 0,
                      width: "min(320px, 88vw)",
                      maxHeight: "100dvh",
                      overflowY: "auto",
                      zIndex: 9999,
                    }
                  : {
                      position: "fixed",
                      bottom: coords!.bottom,
                      left: coords!.left,
                      width: coords!.width,
                      overflowY: "auto",
                      zIndex: 9999,
                    }
              }
              className={cn(
                "isolate bg-background text-foreground shadow-2xl",
                variant === "mobile"
                  ? cn(
                      "overflow-x-hidden rounded-e-2xl border-e border-border",
                      "transform transition-transform duration-200 ease-out",
                      drawerEntered ? "translate-x-0" : "-translate-x-full",
                    )
                  : "origin-bottom-left overflow-hidden rounded-2xl border border-border",
              )}
            >
              {/* Mobile Drawer Header */}
              {variant === "mobile" && (
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-lg font-bold">
                    Menu
                  </span>

                  <button
                    type="button"
                    onClick={close}
                    aria-label="Close menu"
                    className="rounded-full p-2 transition-colors hover:bg-muted"
                  >
                    <X className="size-5" />
                  </button>
                </div>
              )}

              {/* Active user */}
              <div className="bg-background px-4 py-4">
                <div className="flex items-center gap-3">
                  <UserAvatar avatarUrl={triggerUser.avatarUrl} />

                  <div className="min-w-0 flex-1 text-start">
                    <p className="truncate text-sm font-bold leading-tight">
                      {triggerUser.fullName}
                    </p>

                    <p className="truncate text-xs text-muted-foreground">
                      @{triggerUser.username}
                    </p>
                  </div>

                  {variant === "mobile" ? (
                    <button
                      type="button"
                      aria-label="Toggle accounts"
                      aria-expanded={accountsExpanded}
                      onClick={() =>
                        setAccountsExpanded((previous) => !previous)
                      }
                      className="rounded-full p-2 transition-colors hover:bg-muted"
                    >
                      <ChevronDown
                        className={cn(
                          "size-5 transition-transform duration-200",
                          accountsExpanded && "rotate-180",
                        )}
                      />
                    </button>
                  ) : (
                    <CheckIcon />
                  )}
                </div>

                {variant === "mobile" && (
                  <div className="mt-4 flex items-center gap-5 text-sm">
                    <div>
                      <span className="font-bold">
                        {triggerUser.followingCount.toLocaleString(locale)}
                      </span>
                      <span className="ms-1 text-muted-foreground">
                        Following
                      </span>
                    </div>

                    <div>
                      <span className="font-bold">
                        {triggerUser.followersCount.toLocaleString(locale)}
                      </span>
                      <span className="ms-1 text-muted-foreground">
                        Followers
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <hr className="border-border" />

              {/* Account Navigation - Mobile Only */}
              {variant === "mobile" && (
                <>
                  <div className="bg-background py-1">
                    <Link
                      href={`/${locale}/a/${deviceAccountId}/profile/${triggerUser.username}`}
                      role="menuitem"
                      onClick={close}
                      className="flex w-full items-center gap-3 px-4 py-3 text-start text-sm font-medium transition-colors hover:bg-muted"
                    >
                      <User className="size-5 shrink-0" />
                      <span>Profile</span>
                    </Link>

                    <Link
                      href={`/${locale}/a/${deviceAccountId}/bookmarks`}
                      role="menuitem"
                      onClick={close}
                      className="flex w-full items-center gap-3 px-4 py-3 text-start text-sm font-medium transition-colors hover:bg-muted"
                    >
                      <Bookmark className="size-5 shrink-0" />
                      <span>Bookmarks</span>
                    </Link>

                    <Link
                      href={`/${locale}/a/${deviceAccountId}/settings`}
                      role="menuitem"
                      onClick={close}
                      className="flex w-full items-center gap-3 px-4 py-3 text-start text-sm font-medium transition-colors hover:bg-muted"
                    >
                      <Settings className="size-5 shrink-0" />
                      <span>Settings</span>
                    </Link>
                  </div>

                  <hr className="border-border" />
                </>
              )}

              {/* Loading */}
              {loading && (
                <div className="bg-background py-1">
                  <AvatarSkeletonRow />
                </div>
              )}

              {/* Error */}
              {error && !loading && (
                <p className="bg-background px-4 py-3 text-sm text-destructive">
                  {error}
                </p>
              )}

              {/* Other accounts */}
              {variant === "mobile" &&
                accountsExpanded &&
                !loading &&
                !error &&
                otherUsers.length > 0 && (
                  <>
                    {otherUsers.map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        role="menuitem"
                        disabled={switchingSessionId !== null || signoutLoading}
                        aria-busy={switchingSessionId === session.id}
                        onClick={() => void handleSwitch(session.id)}
                        className="
                          flex w-full items-center gap-3
                          bg-background px-4 py-3
                          text-start transition-colors
                          hover:bg-muted
                          disabled:cursor-wait disabled:opacity-60
                        "
                      >
                        <UserAvatar avatarUrl={session.avatarUrl} />

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {session.fullName}
                          </p>

                          <p className="truncate text-xs text-muted-foreground">
                            @{session.username}
                          </p>
                        </div>

                        {switchingSessionId === session.id && (
                          <svg
                            className="size-5 shrink-0 animate-spin text-primary"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-label="Switching account"
                          >
                            <circle
                              cx="12"
                              cy="12"
                              r="9"
                              stroke="currentColor"
                              strokeWidth="3"
                              className="opacity-25"
                            />

                            <path
                              d="M21 12a9 9 0 0 0-9-9"
                              stroke="currentColor"
                              strokeWidth="3"
                              strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </button>
                    ))}

                    <hr className="border-border" />
                  </>
                )}

              {/* Actions */}
              {!loading && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      router.push(`/${locale}/login?mode=add`);
                    }}
                    className="
                      flex w-full items-center gap-3
                      bg-background px-4 py-3
                      text-start transition-colors
                      hover:bg-muted
                    "
                  >
                    <PlusAvatarIcon />

                    <span className="text-sm font-medium">
                      {t("addAccount")}
                    </span>
                  </button>

                  <hr className="border-border" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      setSignoutError(null);
                      setLogoutDialogOpen(true);
                    }}
                    className="
                      w-full bg-background px-4 py-3
                      text-start text-sm font-medium
                      transition-colors hover:bg-muted
                    "
                  >
                    {t("logoutUser", {
                      username: triggerUser.username,
                    })}
                  </button>
                </>
              )}
            </div>
          </>,
          document.body,
        )}

      <LogoutConfirmDialog
        open={logoutDialogOpen}
        username={triggerUser.username}
        loading={signoutLoading}
        error={signoutError}
        onCancel={() => {
          if (signoutLoading) return;

          setLogoutDialogOpen(false);
          setSignoutError(null);
        }}
        onConfirm={handleSignout}
      />
    </div>
  );
}