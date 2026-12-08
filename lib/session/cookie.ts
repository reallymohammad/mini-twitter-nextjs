//lib\session\cookie.ts
import { cookies } from "next/headers";

import {
  ACCOUNT_SLOTS,
  ABSOLUTE_EXPIRATION_DAYS,
  INSTALLATION_INACTIVITY_DAYS,
  getCookieProfile,
  isAccountSlot,
} from "./constants";

import type { AccountSlot } from "./types";

import {
  generateInstallationProof,
  hashInstallationProof,
  isWellFormedInstallationProof,
  isWellFormedToken,
} from "./crypto";

/**
 * COOKIE CONTRACT
 *
 * Read-only (safe in Server Components, layouts and pages):
 *   getSessionTokenForSlot, getActiveSlot, getInstallationProof
 *
 * Cookie-MUTATING (Route Handlers and Server Actions ONLY; in a
 * Server Component, layout or page, Next.js throws):
 *   setSessionTokenForSlot, clearSessionTokenForSlot,
 *   setActiveSlot, clearActiveSlot, activateSlotCredentials,
 *   clearActiveCredentialsBestEffort,
 *   setInstallationProof, clearInstallationProof,
 *   clearAllInstallationCookies
 *
 * The active-slot cookie is only a pointer, never a credential.
 */

const DAY_SECONDS = 24 * 60 * 60;

type SessionCookieOptions = {
  remember: boolean;
  absoluteExpiresAt: Date;
};

function getSlotIndex(slot: AccountSlot): number {
  return ACCOUNT_SLOTS.indexOf(slot);
}

function getSlotCookieName(slot: AccountSlot): string {
  const profile = getCookieProfile();
  const index = getSlotIndex(slot);
  const name = profile.sessionSlots[index];

  if (!name) {
    throw new Error("Invalid account slot");
  }

  return name;
}

function cookieBaseOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

/**
 * Expire a cookie using the same security attributes
 * with which it was originally created.
 */
function expireCookie(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  name: string,
): void {
  cookieStore.set(name, "", {
    ...cookieBaseOptions(),
    maxAge: 0,
    expires: new Date(0),
  });
}

function getRemainingMaxAge(expiresAt: Date): number {
  const remainingMs = expiresAt.getTime() - Date.now();

  if (!Number.isFinite(remainingMs)) {
    return 0;
  }

  return Math.max(0, Math.floor(remainingMs / 1000));
}

function getPersistentSessionMaxAge(
  absoluteExpiresAt: Date,
): number {
  const absoluteLimit = ABSOLUTE_EXPIRATION_DAYS * DAY_SECONDS;

  return Math.min(
    absoluteLimit,
    getRemainingMaxAge(absoluteExpiresAt),
  );
}

// ------------------------------------------
// SESSION SLOT COOKIES
// ------------------------------------------

/** READ-ONLY. */
export async function getSessionTokenForSlot(
  slot: AccountSlot,
): Promise<string | null> {
  if (!isAccountSlot(slot)) {
    return null;
  }

  const cookieStore = await cookies();
  const value = cookieStore.get(getSlotCookieName(slot))?.value;

  return isWellFormedToken(value) ? value : null;
}

/** MUTATES COOKIES. */
export async function setSessionTokenForSlot(
  slot: AccountSlot,
  token: string,
  options: SessionCookieOptions,
): Promise<void> {
  if (!isAccountSlot(slot)) {
    throw new Error("Invalid account slot");
  }

  if (!isWellFormedToken(token)) {
    throw new Error("Invalid session token format");
  }

  const cookieStore = await cookies();
  const name = getSlotCookieName(slot);
  const baseOptions = cookieBaseOptions();

  if (!options.remember) {
    cookieStore.set(name, token, baseOptions);
    return;
  }

  const maxAge = getPersistentSessionMaxAge(
    options.absoluteExpiresAt,
  );

  if (maxAge <= 0) {
    throw new Error("Session has expired");
  }

  cookieStore.set(name, token, {
    ...baseOptions,
    maxAge,
  });
}

/** MUTATES COOKIES. */
export async function clearSessionTokenForSlot(
  slot: AccountSlot,
): Promise<void> {
  if (!isAccountSlot(slot)) {
    return;
  }

  const cookieStore = await cookies();

  expireCookie(cookieStore, getSlotCookieName(slot));
}

// ------------------------------------------
// ACTIVE SLOT POINTER
// ------------------------------------------

/** READ-ONLY. */
export async function getActiveSlot(): Promise<AccountSlot | null> {
  const cookieStore = await cookies();
  const profile = getCookieProfile();

  const value = cookieStore.get(profile.activeSlot)?.value;

  return isAccountSlot(value) ? value : null;
}

/** MUTATES COOKIES. */
export async function setActiveSlot(
  slot: AccountSlot,
  options: SessionCookieOptions,
): Promise<void> {
  if (!isAccountSlot(slot)) {
    throw new Error("Invalid account slot");
  }

  const cookieStore = await cookies();
  const profile = getCookieProfile();
  const baseOptions = cookieBaseOptions();

  if (!options.remember) {
    cookieStore.set(profile.activeSlot, slot, baseOptions);
    return;
  }

  const maxAge = getPersistentSessionMaxAge(
    options.absoluteExpiresAt,
  );

  if (maxAge <= 0) {
    expireCookie(cookieStore, profile.activeSlot);
    return;
  }

  cookieStore.set(profile.activeSlot, slot, {
    ...baseOptions,
    maxAge,
  });
}

/** MUTATES COOKIES. */
export async function clearActiveSlot(): Promise<void> {
  const cookieStore = await cookies();
  const profile = getCookieProfile();

  expireCookie(cookieStore, profile.activeSlot);
}

/**
 * MUTATES COOKIES.
 *
 * The ONLY sanctioned way for login / add-account / switch flows to
 * deliver credentials: it always writes the slot token AND the
 * active-slot pointer together, so a stale pointer can never end up
 * selecting a newly added account by accident.
 *
 * If the pointer cannot be written the slot token is cleared again
 * and the error is rethrown. The caller must then revoke the Session
 * it just created (a token that cannot be activated must not remain
 * valid).
 */
export async function activateSlotCredentials(
  slot: AccountSlot,
  token: string,
  options: SessionCookieOptions,
): Promise<void> {
  await setSessionTokenForSlot(slot, token, options);

  try {
    await setActiveSlot(slot, options);
  } catch (error) {
    await clearSessionTokenForSlot(slot).catch(() => null);
    throw error;
  }
}

/**
 * MUTATES COOKIES (best effort, never throws).
 *
 * Clears the slot token and the active-slot pointer of a slot whose
 * credentials were found to be invalid. When cookies cannot be
 * written (Server Component) the stale cookies are simply evaluated
 * again on the next request. Returns whether both were cleared.
 */
export async function clearActiveCredentialsBestEffort(
  slot: AccountSlot,
): Promise<boolean> {
  try {
    await clearSessionTokenForSlot(slot);
    await clearActiveSlot();
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------
// INSTALLATION PROOF
// ------------------------------------------

/** READ-ONLY. */
export async function getInstallationProof(): Promise<string | null> {
  const cookieStore = await cookies();
  const profile = getCookieProfile();

  const value = cookieStore.get(
    profile.installationProof,
  )?.value;

  return isWellFormedInstallationProof(value)
    ? value
    : null;
}

/** MUTATES COOKIES. */
export async function setInstallationProof(
  proof: string,
): Promise<void> {
  if (!isWellFormedInstallationProof(proof)) {
    throw new Error("Invalid installation proof format");
  }

  const cookieStore = await cookies();
  const profile = getCookieProfile();

  cookieStore.set(profile.installationProof, proof, {
    ...cookieBaseOptions(),
    maxAge: INSTALLATION_INACTIVITY_DAYS * DAY_SECONDS,
  });
}

/** MUTATES COOKIES. */
export async function clearInstallationProof(): Promise<void> {
  const cookieStore = await cookies();
  const profile = getCookieProfile();

  expireCookie(cookieStore, profile.installationProof);
}

export function createNewInstallationProof(): {
  proof: string;
  proofHash: string;
} {
  const proof = generateInstallationProof();

  return {
    proof,
    proofHash: hashInstallationProof(proof),
  };
}

// ------------------------------------------
// CLEAR ALL LOCAL INSTALLATION COOKIES
// ------------------------------------------

/** MUTATES COOKIES. */
export async function clearAllInstallationCookies(): Promise<void> {
  const cookieStore = await cookies();
  const profile = getCookieProfile();

  for (const slot of ACCOUNT_SLOTS) {
    expireCookie(cookieStore, getSlotCookieName(slot));
  }

  expireCookie(cookieStore, profile.activeSlot);
  expireCookie(cookieStore, profile.installationProof);
}