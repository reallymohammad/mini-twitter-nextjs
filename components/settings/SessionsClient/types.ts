
export type DateValue = Date | string;

export type ConnectedAccount = {
  id: string;
  username: string;
  fullName: string | null;
  slot: string;
  isActive: boolean;
  hasValidSession: boolean;
};

export type SessionItem = {
  id: string;
  device: string | null;
  ip: string | null;
  location: string | null;
  expiresAt: DateValue;
  createdAt: DateValue;
  lastSeenAt: DateValue | null;
};

export type LoginHistoryItem = {
  id: string;
  ip: string | null;
  location: string | null;
  device: string | null;
  createdAt: DateValue;
};

export interface SessionsClientProps {
  locale: string;
  accounts: ConnectedAccount[];
  sessions: SessionItem[];
  loginHistory: LoginHistoryItem[];
  activeSessionId: string;
  initialLoginAlerts: boolean;
}

export type PendingRevokeAction =
  | {
      type: "single";
      sessionId: string;
    }
  | {
      type: "all";
    }
  | null;
