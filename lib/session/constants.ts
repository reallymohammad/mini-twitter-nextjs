import type { AccountSlot } from "./types";

export const DAY_MS = 86_400_000;

export const ACCOUNT_SLOTS = [
  "SLOT_1",
  "SLOT_2",
  "SLOT_3",
  "SLOT_4",
  "SLOT_5",
] as const satisfies readonly AccountSlot[];

/**
 * Runtime guard. Client-provided slot values MUST pass through this
 * before being used in a query, an enum cast or a cookie name.
 */
export function isAccountSlot(value: unknown): value is AccountSlot {
  return (
    typeof value === "string" &&
    (ACCOUNT_SLOTS as readonly string[]).includes(value)
  );
}

export const MAX_ACCOUNTS_PER_INSTALLATION = 5;

export const SLIDING_EXPIRATION_DAYS = 7;
export const ABSOLUTE_EXPIRATION_DAYS = 30;
export const SHORT_SESSION_DAYS = 1;

export const LAST_SEEN_UPDATE_MS = 15 * 60 * 1000;
export const INSTALLATION_LAST_SEEN_UPDATE_MS = DAY_MS;

export const ROTATION_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const RACE_WINDOW_MS = 10 * 1000;
export const RETENTION_MARGIN_MS = DAY_MS;

export const INSTALLATION_INACTIVITY_DAYS = 90;
export const SESSION_RETENTION_DAYS = 30;
export const CONSUMED_TOKEN_RETENTION_DAYS = 7;
export const SESSION_HISTORY_RETENTION_DAYS = 90;
export const AUTH_EVENT_RETENTION_DAYS = 180;
export const REVOKED_INSTALLATION_RETENTION_DAYS = 90;

/**
 * Input limits for credential-bearing operations.
 * Values over the limit are rejected, never truncated.
 * (bcrypt itself only uses the first 72 bytes of a password.)
 */
export const MAX_PASSWORD_INPUT_LENGTH = 1024;
export const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const PRODUCTION_COOKIE_NAMES = {
  sessionSlots: [
    "__Host-s1",
    "__Host-s2",
    "__Host-s3",
    "__Host-s4",
    "__Host-s5",
  ],
  activeSlot: "__Host-active-slot",
  installationProof: "__Host-install-proof",
} as const;

const DEVELOPMENT_COOKIE_NAMES = {
  sessionSlots: [
    "dev-session-s1",
    "dev-session-s2",
    "dev-session-s3",
    "dev-session-s4",
    "dev-session-s5",
  ],
  activeSlot: "dev-active-slot",
  installationProof: "dev-install-proof",
} as const;

export function getCookieProfile() {
  return process.env.NODE_ENV === "production"
    ? PRODUCTION_COOKIE_NAMES
    : DEVELOPMENT_COOKIE_NAMES;
}

if (
  INSTALLATION_INACTIVITY_DAYS <=
  ABSOLUTE_EXPIRATION_DAYS + 1
) {
  throw new Error(
    "INSTALLATION_INACTIVITY_DAYS must exceed ABSOLUTE_EXPIRATION_DAYS + 1",
  );
}