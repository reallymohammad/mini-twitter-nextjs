
"use client";

import { useState } from "react";
import { LoaderCircle, LogOut, User } from "lucide-react";
import { useTranslations } from "next-intl";

import LogoutConfirmDialog from "@/components/layout/LogoutConfirmDialog";

import type { ConnectedAccount } from "../types";

interface Props {
  accounts: ConnectedAccount[];
  busyKey: string | null;
  isBusy: boolean;
  onRemoveAccount: (accountId: string) => Promise<void>;
}

export default function ConnectedAccountsSection({
  accounts,
  busyKey,
  isBusy,
  onRemoveAccount,
}: Props) {
  const t = useTranslations("Settings.Sessions");

  const [selectedAccount, setSelectedAccount] =
    useState<ConnectedAccount | null>(null);

  const isRemovingSelectedAccount =
    selectedAccount !== null &&
    busyKey === `account:${selectedAccount.id}`;

  function handleCancelRemoval() {
    if (isRemovingSelectedAccount) return;

    setSelectedAccount(null);
  }

  async function handleConfirmRemoval() {
    if (!selectedAccount || isBusy) return;

    await onRemoveAccount(selectedAccount.id);

    setSelectedAccount(null);
  }

  return (
    <>
      <section aria-labelledby="connected-accounts-heading">
        <div className="mb-3">
          <h2
            id="connected-accounts-heading"
            className="text-base font-bold tracking-tight sm:text-lg"
          >
            {t("connectedAccounts")}
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
          {accounts.length === 0 ? (
            <p className="px-4 py-5 text-sm leading-6 text-muted-foreground sm:px-5">
              {t("noConnectedAccounts")}
            </p>
          ) : (
            <div className="divide-y divide-border/70">
              {accounts.map((account) => {
                const accountBusy =
                  busyKey === `account:${account.id}`;

                return (
                  <div
                    key={account.id}
                    className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                        aria-hidden="true"
                      >
                        <User size={18} />
                      </div>

                      <div className="min-w-0">
                        <p className="truncate font-semibold leading-6">
                          {account.fullName || account.username}
                        </p>

                        <p className="truncate text-sm text-muted-foreground">
                          @{account.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex w-full shrink-0 flex-col items-stretch gap-2 sm:w-auto sm:items-end">
                      {account.isActive ? (
                        <span className="self-end rounded-full bg-green-500/10 px-3 py-1.5 text-xs font-semibold text-green-600 dark:text-green-400">
                          {t("active")}
                        </span>
                      ) : account.hasValidSession ? (
                        <button
                          type="button"
                          title={t("removeAccount")}
                          aria-label={t("removeAccount")}
                          disabled={isBusy}
                          onClick={() =>
                            setSelectedAccount(account)
                          }
                          className="inline-flex min-h-11 min-w-11 items-center justify-center self-end rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
                        >
                          {accountBusy ? (
                            <LoaderCircle
                              size={18}
                              className="animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <LogOut
                              size={18}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <LogoutConfirmDialog
        open={selectedAccount !== null}
        username={selectedAccount?.username ?? ""}
        loading={isRemovingSelectedAccount}
        error={null}
        onCancel={handleCancelRemoval}
        onConfirm={handleConfirmRemoval}
      />
    </>
  );
}
