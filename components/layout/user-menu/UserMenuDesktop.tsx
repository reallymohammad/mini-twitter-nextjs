"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { createPortal } from "react-dom";
import LogoutConfirmDialog from "../LogoutConfirmDialog";
import { useDismiss } from "./hooks/useDismiss";
import { useDropdownPosition } from "./hooks/useDropdownPosition";
import { useUserMenuController } from "./hooks/useUserMenuController";
import MenuFooter from "./parts/MenuFooter";
import SessionsStatus from "./parts/SessionsStatus";
import UserIdentity from "./parts/UserIdentity";
import { CheckIcon, DotsIcon } from "./parts/icons";
import type { UserMenuVariantProps } from "./types";

export default function UserMenuDesktop({
  initialUser,
  activeSessionId,
}: UserMenuVariantProps) {
  const router = useRouter();
  const locale = useLocale();

  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setOpen(false), []);

  const { triggerUser, accounts, signout, isBusy } = useUserMenuController({
    initialUser,
    activeSessionId,
    onSignedOut: close,
  });

  const coords = useDropdownPosition(open, triggerRef);
  useDismiss({ open, close, menuRef, triggerRef });

  useEffect(() => setMounted(true), []);

  function handleToggle() {
    if (isBusy) return;

    if (open) {
      close();
      accounts.abort();
      return;
    }

    setOpen(true);
    void accounts.fetchSessions();
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={isBusy}
        aria-busy={accounts.switchingSessionId !== null}
        onClick={handleToggle}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex w-full min-w-0 items-center gap-3 rounded-full px-3 py-2 text-start transition-colors hover:bg-muted"
      >
        <UserIdentity
          avatarUrl={triggerUser.avatarUrl}
          fullName={triggerUser.fullName}
          username={triggerUser.username}
        />
        <DotsIcon />
      </button>

      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              bottom: coords.bottom,
              insetInlineStart: coords.inlineStart,
              width: coords.width,
              transformOrigin: coords.isRtl ? "bottom right" : "bottom left",
              overflowY: "auto",
              zIndex: 9999,
            }}
            className="isolate origin-bottom-left overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl"
          >
            <div className="flex items-center gap-3 bg-background px-4 py-4">
              <UserIdentity
                avatarUrl={triggerUser.avatarUrl}
                fullName={triggerUser.fullName}
                username={triggerUser.username}
              />
              <CheckIcon />
            </div>

            <hr className="border-border" />

            <SessionsStatus loading={accounts.loading} error={accounts.error} />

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
          </div>,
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
