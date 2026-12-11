import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";

export type SessionRevocationScope =
  PrismaTypes.SessionWhereInput;

export type SessionRevocationReason =
  | "USER_LOGOUT"
  | "LOGOUT_ALL"
  | "ACCOUNT_REMOVED"
  | "SESSION_REPLACED"
  | "PASSWORD_CHANGED"
  | "SECURITY_REVOCATION"
  | "INSTALLATION_REVOKED"
  | "INACTIVITY_CLEANUP"
  | "TOKEN_REUSE_DETECTED"
  | "ADMIN_REVOCATION"
  | "LEGACY_REVOCATION"
  | "TOKEN_ROTATION_COOKIE_FAILURE"
  |"SESSION_COOKIE_DELIVERY_FAILURE";

export type SessionRevocationResult = {
  count: number;
};

export type SessionRevocationOptions = {
  /**
   * Explicit opt-in for a reviewed, intentionally broad scope
   * (for example a future cleanup job). Defaults to false.
   * Without it the scope must be anchored to an identity.
   */
  allowBroadScope?: boolean;
};

const SESSION_ANCHOR_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "userId",
  "deviceAccountId",
  "familyId",
  "tokenHash",
]);

const DEVICE_ACCOUNT_ANCHOR_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "userId",
  "installationId",
]);

function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype || prototype === null
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * An anchor value pins a field to specific identities:
 * a non-empty string, { equals: "..." } or { in: ["...", ...] }.
 * Negations (not, notIn), ranges and null never anchor.
 */
function isAnchorValue(value: unknown): boolean {
  if (isNonEmptyString(value)) {
    return true;
  }

  if (!isPlainObject(value)) {
    return false;
  }

  const keys = Object.keys(value).filter(
    (key) => value[key] !== undefined,
  );

  if (keys.length !== 1) {
    return false;
  }

  const [key] = keys;

  if (key === "equals") {
    return isNonEmptyString(value.equals);
  }

  if (key === "in") {
    return (
      Array.isArray(value.in) &&
      value.in.length > 0 &&
      value.in.every(isNonEmptyString)
    );
  }

  return false;
}

function isDeviceAccountAnchor(value: unknown): boolean {
  if (!isPlainObject(value)) {
    return false;
  }

  const target = "is" in value ? value.is : value;

  if (!isPlainObject(target)) {
    return false;
  }

  return Object.entries(target).some(
    ([key, entry]) =>
      entry !== undefined &&
      DEVICE_ACCOUNT_ANCHOR_FIELDS.has(key) &&
      isAnchorValue(entry),
  );
}

/**
 * True only when the scope can never match more than the rows
 * belonging to the identities it names.
 *
 * - Top-level keys are AND-ed: one anchor is enough.
 * - AND: one anchored clause is enough.
 * - OR: every branch must be anchored.
 * - NOT never anchors.
 */
function hasAnchor(scope: unknown): boolean {
  if (!isPlainObject(scope)) {
    return false;
  }

  for (const [key, value] of Object.entries(scope)) {
    if (value === undefined) {
      continue;
    }

    if (SESSION_ANCHOR_FIELDS.has(key) && isAnchorValue(value)) {
      return true;
    }

    if (key === "deviceAccount" && isDeviceAccountAnchor(value)) {
      return true;
    }

    if (key === "AND") {
      const clauses = Array.isArray(value) ? value : [value];

      if (clauses.some(hasAnchor)) {
        return true;
      }
    }

    if (key === "OR") {
      if (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every(hasAnchor)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Reject empty scopes, including empty logical conditions.
 */
function hasEffectiveScope(value: unknown): boolean {
  if (value === undefined) {
    return false;
  }

  if (value === null) {
    return true;
  }

  if (Array.isArray(value)) {
    return (
      value.length > 0 &&
      value.every(hasEffectiveScope)
    );
  }

  if (typeof value !== "object") {
    return true;
  }

  const prototype = Object.getPrototypeOf(value);

  // Date and other non-plain values are valid filter values.
  if (
    prototype !== Object.prototype &&
    prototype !== null
  ) {
    return true;
  }

  const entries = Object.entries(value).filter(
    ([, entry]) => entry !== undefined,
  );

  if (entries.length === 0) {
    return false;
  }

  return entries.every(([, entry]) =>
    hasEffectiveScope(entry),
  );
}

/**
 * Centralized Session revocation.
 *
 * Must be called inside the transaction that owns the operation.
 * Session rows are retained for audit/history; expiresAt is only
 * ever clamped down, never extended.
 *
 * The scope must be anchored to an identity (id, userId,
 * deviceAccountId, familyId, tokenHash or deviceAccount.*) unless the
 * caller explicitly passes { allowBroadScope: true }.
 *
 * Lock order for account-related operations:
 * Installation -> DeviceAccount -> User -> Session.
 */
export async function revokeSessionRows(
  scope: SessionRevocationScope,
  reason: SessionRevocationReason,
  now: Date,
  tx: PrismaTypes.TransactionClient,
  options: SessionRevocationOptions = {},
): Promise<SessionRevocationResult> {
  if (!hasEffectiveScope(scope)) {
    throw new Error(
      "Session revocation requires an explicit non-empty scope",
    );
  }

  if (options.allowBroadScope !== true && !hasAnchor(scope)) {
    throw new Error(
      "Session revocation scope must be anchored to an identity",
    );
  }

  const targets = await tx.session.findMany({
    where: {
      AND: [
        scope,
        { revokedAt: null },
      ],
    },
    select: {
      id: true,
    },
    orderBy: {
      id: "asc",
    },
  });

  if (targets.length === 0) {
    return { count: 0 };
  }

  const ids = targets.map((session) => session.id);

  // Lock target rows in a deterministic order.
  await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`
      SELECT "id"
      FROM "Session"
      WHERE "id" IN (${Prisma.join(ids)})
      ORDER BY "id"
      FOR UPDATE
    `,
  );

  // Re-check the scope after acquiring locks.
  const stillMatching = await tx.session.findMany({
    where: {
      AND: [
        scope,
        { revokedAt: null },
        { id: { in: ids } },
      ],
    },
    select: {
      id: true,
    },
    orderBy: {
      id: "asc",
    },
  });

  if (stillMatching.length === 0) {
    return { count: 0 };
  }

  const matchingIds = stillMatching.map(
    (session) => session.id,
  );

  const count = await tx.$executeRaw(
    Prisma.sql`
      UPDATE "Session"
      SET
        "revokedAt" = ${now},
        "revokedReason" = ${reason},
        "expiresAt" = LEAST("expiresAt", ${now}),
        "updatedAt" = ${now}
      WHERE
        "id" IN (${Prisma.join(matchingIds)})
        AND "revokedAt" IS NULL
    `,
  );

  return { count };
}