
"use client";

import { useFormatter } from "next-intl";

import { useSessionsManager } from "./hooks/useSessionsManager";

import ConnectedAccountsSection from "./components/ConnectedAccountsSection";
import SecuritySettingsSection from "./components/SecuritySettingsSection";
import ActiveSessionsSection from "./components/ActiveSessionsSection";
import LoginHistorySection from "./components/LoginHistorySection";

import SessionPasswordDialog from "./SessionPasswordDialog";

import type { SessionsClientProps } from "./types";

export default function SessionsClient({
  locale,
  accounts,
  sessions,
  loginHistory,
  activeSessionId,
  initialLoginAlerts,
}: SessionsClientProps) {
  const formatter = useFormatter();

 
const {
  busyKey,
  error,
  isBusy,
  isSavingLoginAlerts,
  loginAlerts,
  optimisticAccounts,
  optimisticSessions,
  pendingRevoke,
  handleRemoveAccount,
  openRevokeConfirmation,
  closeRevokeConfirmation,
  handleConfirmRevocation,
  handleLoginAlertsChange,
} = useSessionsManager({
  locale,
  accounts,
  sessions,
  activeSessionId,
  initialLoginAlerts,
});


  function formatDate(value: Date | string): string {
    return formatter.dateTime(new Date(value), {
      dateStyle: "short",
      timeStyle: "short",
    });
  }

  return (
    <div className="relative space-y-8">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-red-600 dark:text-red-400"
        >
          {error}
        </div>
      )}

      <ConnectedAccountsSection
        accounts={optimisticAccounts}
        busyKey={busyKey}
        isBusy={isBusy}
        onRemoveAccount={handleRemoveAccount}
      />

      <SecuritySettingsSection
        loginAlerts={loginAlerts}
        isBusy={isBusy}
        isSaving={isSavingLoginAlerts}
        onChange={handleLoginAlertsChange}
      />

      <ActiveSessionsSection
sessions={optimisticSessions}
        activeSessionId={activeSessionId}
        isBusy={isBusy}
        onRevokeSession={(sessionId) =>
          openRevokeConfirmation({
            type: "single",
            sessionId,
          })
        }
        onRevokeAll={() =>
          openRevokeConfirmation({
            type: "all",
          })
        }
        formatDate={formatDate}
      />

      <LoginHistorySection
        loginHistory={loginHistory}
        formatDate={formatDate}
      />

    
      {pendingRevoke && (
        <SessionPasswordDialog
          open={Boolean(pendingRevoke)}
          busy={isBusy}
          error={error}
          onConfirm={handleConfirmRevocation}
          onCancel={closeRevokeConfirmation}
        />
      )}

    </div>
  );
}
