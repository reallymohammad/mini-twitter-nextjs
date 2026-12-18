"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Bookmark, ChevronDown, Settings, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import LogoutConfirmDialog from "../LogoutConfirmDialog";
import { useDismiss } from "./hooks/useDismiss";
import { useDrawer } from "./hooks/useDrawer";
import { useUserMenuController } from "./hooks/useUserMenuController";
import AccountRow from "./parts/AccountRow";
import MenuFooter from "./parts/MenuFooter";
import SessionsStatus from "./parts/SessionsStatus";
import UserIdentity from "./parts/UserIdentity";
import type { TriggerUser, UserMenuVariantProps } from "./types";

const navLinkClass =
  "flex w-full items-center gap-3 px-4 py-3 text-start text-sm font-medium transition-colors hover:bg-muted";

/* ---------- Trigger (avatar + "Profile" label in the bottom bar) ---------- */

interface TriggerProps {
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  user: TriggerUser;
  open: boolean;
  disabled: boolean;
  busy: boolean;
  profileLabel: string;
  openLabel: string;
  onClick: () => void;
}

function MobileTrigger({
  triggerRef,
  user,
  open,
  disabled,
  busy,
  profileLabel,
  openLabel,
  onClick,
}: TriggerProps) {
  return (
    <div className="flex flex-col items-center justify-center">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-busy={busy}
        aria-label={openLabel}
        onClick={onClick}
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
          {user.avatarUrl ? (
            <Image
              src={user.avatarUrl}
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
        {profileLabel}
      </span>
    </div>
  );
}

/* ---------- Drawer pieces ---------- */

function DrawerHeader({
  onClose,
  title,
  closeLabel,
}: {
  onClose: () => void;
  title: string;
  closeLabel: string;
}) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <span className="text-lg font-bold">{title}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="rounded-full p-2 transition-colors hover:bg-muted"
      >
        <X className="size-5" />
      </button>
    </div>
  );
}

interface ActiveUserSectionProps {
  user: TriggerUser;
  locale: string;
  expanded: boolean;
  followingLabel: string;
  followersLabel: string;
  toggleLabel: string;
  onToggle: () => void;
}

function ActiveUserSection({
  user,
  locale,
  expanded,
  followingLabel,
  followersLabel,
  toggleLabel,
  onToggle,
}: ActiveUserSectionProps) {
  return (
    <div className="bg-background px-4 py-4">
      <div className="flex items-center gap-3">
        <UserIdentity
          avatarUrl={user.avatarUrl}
          fullName={user.fullName}
          username={user.username}
        />

        <button
          type="button"
          aria-label={toggleLabel}
          aria-expanded={expanded}
          onClick={onToggle}
          className="rounded-full p-2 transition-colors hover:bg-muted"
        >
          <ChevronDown
            className={cn(
              "size-5 transition-transform duration-200",
              expanded && "rotate-180",
            )}
          />
        </button>
      </div>

      <div className="mt-4 flex items-center gap-5 text-sm">
        <div>
          <span className="font-bold">
            {user.followingCount.toLocaleString(locale)}
          </span>
          <span className="ms-1 text-muted-foreground">{followingLabel}</span>
        </div>

        <div>
          <span className="font-bold">
            {user.followersCount.toLocaleString(locale)}
          </span>
          <span className="ms-1 text-muted-foreground">{followersLabel}</span>
        </div>
      </div>
    </div>
  );
}

interface AccountNavProps {
  basePath: string;
  username: string;
  labels: { profile: string; bookmarks: string; settings: string };
  onNavigate: () => void;
}

function AccountNav({ basePath, username, labels, onNavigate }: AccountNavProps) {
  return (
    <>
      <div className="bg-background py-1">
        <Link
          href={`${basePath}/profile/${username}`}
          role="menuitem"
          onClick={onNavigate}
          className={navLinkClass}
        >
          <User className="size-5 shrink-0" />
          <span>{labels.profile}</span>
        </Link>

        <Link
          href={`${basePath}/bookmarks`}
          role="menuitem"
          onClick={onNavigate}
          className={navLinkClass}
        >
          <Bookmark className="size-5 shrink-0" />
          <span>{labels.bookmarks}</span>
        </Link>

        <Link
          href={`${basePath}/settings`}
          role="menuitem"
          onClick={onNavigate}
          className={navLinkClass}
        >
          <Settings className="size-5 shrink-0" />
          <span>{labels.settings}</span>
        </Link>
      </div>

      <hr className="border-border" />
    </>
  );
}

/* ---------- Main mobile component ---------- */

export default function UserMenuMobile({
  initialUser,
  activeSessionId,
  deviceAccountId,
}: UserMenuVariantProps) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("userMenu");

  const [mounted, setMounted] = useState(false);
  const [isRtl, setIsRtl] = useState(false);
  const [accountsExpanded, setAccountsExpanded] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const { open, entered, openDrawer, close } = useDrawer();

  const { triggerUser, accounts, signout, isBusy } = useUserMenuController({
    initialUser,
    activeSessionId,
    onSignedOut: close,
  });

  useDismiss({ open, close, menuRef, triggerRef });

  useEffect(() => {
    setMounted(true);
    setIsRtl(document.documentElement.dir === "rtl");
  }, []);

  function handleToggle() {
    if (isBusy) return;

    if (open) {
      close();
      accounts.abort();
      return;
    }

    openDrawer();
    void accounts.fetchSessions();
  }

  const basePath = `/${locale}/a/${deviceAccountId}`;
  const showOtherAccounts =
    accountsExpanded &&
    !accounts.loading &&
    !accounts.error &&
    accounts.otherUsers.length > 0;

  return (
    <div className="relative">
      <MobileTrigger
        triggerRef={triggerRef}
        user={triggerUser}
        open={open}
        disabled={isBusy}
        busy={accounts.switchingSessionId !== null}
        profileLabel={t("profile")}
        openLabel={t("openProfileMenu")}
        onClick={handleToggle}
      />

      {mounted &&
        open &&
        createPortal(
          <>
            <button
              type="button"
              aria-label={t("closeNavigationMenu")}
              onClick={close}
              className={cn(
                "fixed inset-0 bg-black/50 transition-opacity duration-200 ease-out",
                entered ? "opacity-100" : "opacity-0",
              )}
              style={{ zIndex: 9998 }}
            />

            <div
              ref={menuRef}
              role="menu"
              style={{
                position: "fixed",
                top: 0,
                insetInlineStart: 0,
                bottom: 0,
                width: "min(320px, 88vw)",
                maxHeight: "100dvh",
                overflowY: "auto",
                zIndex: 9999,
                transform: entered
                  ? "translateX(0)"
                  : isRtl
                    ? "translateX(100%)"
                    : "translateX(-100%)",
              }}
              className={cn(
                "isolate overflow-x-hidden rounded-e-2xl border-e border-border bg-background text-foreground shadow-2xl",
                "transform transition-transform duration-200 ease-out",
              )}
            >
              <DrawerHeader
                onClose={close}
                title={t("menuTitle")}
                closeLabel={t("closeMenu")}
              />

              <ActiveUserSection
                user={triggerUser}
                locale={locale}
                expanded={accountsExpanded}
                followingLabel={t("following")}
                followersLabel={t("followers")}
                toggleLabel={t("toggleAccounts")}
                onToggle={() => setAccountsExpanded((prev) => !prev)}
              />

              <hr className="border-border" />

              <AccountNav
                basePath={basePath}
                username={triggerUser.username}
                labels={{
                  profile: t("profile"),
                  bookmarks: t("bookmarks"),
                  settings: t("settings"),
                }}
                onNavigate={close}
              />

              <SessionsStatus
                loading={accounts.loading}
                error={accounts.error}
              />

              {showOtherAccounts && (
                <>
                  {accounts.otherUsers.map((session) => (
                    <AccountRow
                      key={session.id}
                      session={session}
                      disabled={isBusy}
                      switching={accounts.switchingSessionId === session.id}
                      onSwitch={(id) => void accounts.switchAccount(id, close)}
                    />
                  ))}

                  <hr className="border-border" />
                </>
              )}

              {!accounts.loading && (
                <MenuFooter
                  username={triggerUser.username}
                  onAddAccount={() => {
                    close();
                    router.push(`/${locale}/login?mode=add`);
                  }}
                  onLogout={() => {
                    close();
                    signout.openDialog();
                  }}
                />
              )}
            </div>
          </>,
          document.body,
        )}

      <LogoutConfirmDialog
        open={signout.dialogOpen}
        username={triggerUser.username}
        loading={signout.loading}
        error={signout.error}
        onCancel={signout.cancel}
        onConfirm={signout.confirm}
      />
    </div>
  );
}
