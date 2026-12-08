import "server-only";

// Types (explicit list: SESSION_AUTH_SELECT and SessionAuthRecord are
// internal and intentionally NOT exported)
export { SessionInfrastructureError } from "./session/types";
export type {
  AccountSlot,
  AuthState,
  InstallationInfo,
  IssuedSession,
  ReauthReason,
  RemoveLoggedOutDeviceAccountResult,
  RotationResult,
  SessionInfrastructureErrorCode,
  SessionState,
  UnauthenticatedState,
  ValidatedSession,
} from "./session/types";

// Input validation helpers and limits needed by Route Handlers
export {
  ACCOUNT_SLOTS,
  MAX_ACCOUNTS_PER_INSTALLATION,
  MAX_PASSWORD_INPUT_LENGTH,
  isAccountSlot,
} from "./session/constants";

// Crypto
export * from "./session/crypto";

// Cookie management
export * from "./session/cookie";

// Installation management
export * from "./session/installation";

// Device account slots
export * from "./session/slots";

// Session creation and lifecycle
export * from "./session/create";
export * from "./session/lifecycle";

// Account and session operations
export * from "./session/accounts";

// Audit and revocation
export * from "./session/audit";
export * from "./session/revocation";

export {
  getCurrentUser,
  getCurrentUserById,
  getCurrentAccountContext,
} from "./session/current-user";

export type {
  CurrentUser,
  CurrentAccountContext,
} from "./session/current-user";