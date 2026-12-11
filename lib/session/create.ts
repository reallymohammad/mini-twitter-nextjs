//lib\session\create.ts
import { randomBytes } from "crypto";
import { AuthEventType, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { getGeoDetailsFromIp } from "@/lib/geoip";
import { processLoginSecurity } from "@/lib/auth/security";

import {
  DAY_MS,
  SLIDING_EXPIRATION_DAYS,
  ABSOLUTE_EXPIRATION_DAYS,
  SHORT_SESSION_DAYS,
} from "./constants";

import { generateSecureToken, hashToken } from "./crypto";
import { getClientContext } from "./context";
import { createAuthEvent } from "./audit";
import { revokeSessionRows } from "./revocation";
import { SessionInfrastructureError } from "./types";

import type { IssuedSession } from "./types";

export type CreateSessionInput = {
  userId: string;
  installationId: string;
  deviceAccountId: string;
  remember: boolean;
};

const ACTIVE_SESSION_INDEX =
  "Session_one_unrevoked_per_device_account";

/**
 * Matches only the partial unique index that enforces one unrevoked
 * Session per DeviceAccount. Every other P2002 (for example a
 * tokenHash collision) is NOT matched and is rethrown unchanged.
 */
function isActiveSessionUniqueViolation(
  error: unknown,
): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }

  const target = error.meta?.target;

  return (
    target === ACTIVE_SESSION_INDEX ||
    target === "deviceAccountId" ||
    (Array.isArray(target) &&
      target.length === 1 &&
      target[0] === "deviceAccountId")
  );
}

/**
 * Creates a Session for an already authenticated User.
 *
 * DB ONLY: this function never touches cookies. The caller delivers
 * the returned raw token with activateSlotCredentials() from a Route
 * Handler or Server Action, and must revoke the Session if delivery
 * fails.
 */
export async function createSession({
  userId,
  installationId,
  deviceAccountId,
  remember,
}: CreateSessionInput) {
  const now = new Date();

  const {
    ip,
    ua,
    uaHash,
    deviceDetails,
    deviceId,
  } = await getClientContext();

  const geo = await getGeoDetailsFromIp(ip);

  const token = generateSecureToken();
  const tokenHash = hashToken(token);

  const slidingDays = remember
    ? SLIDING_EXPIRATION_DAYS
    : SHORT_SESSION_DAYS;

  const absoluteDays = remember
    ? ABSOLUTE_EXPIRATION_DAYS
    : SHORT_SESSION_DAYS;

  const expiresAt = new Date(
    now.getTime() + slidingDays * DAY_MS,
  );

  const absoluteExpiresAt = new Date(
    now.getTime() + absoluteDays * DAY_MS,
  );

  let result: Awaited<
    ReturnType<typeof createSessionTransaction>
  >;

  try {
    result = await createSessionTransaction({
      userId,
      installationId,
      deviceAccountId,
      remember,
      tokenHash,
      now,
      expiresAt,
      absoluteExpiresAt,
      ip: ip ?? null,
      uaHash: uaHash ?? null,
      deviceId,
      deviceDetails,
      geo,
    });
  } catch (error) {
    if (isActiveSessionUniqueViolation(error)) {
      throw new SessionInfrastructureError(
        "INSTALLATION_CONFLICT",
      );
    }

    throw error;
  }

  await prisma.sessionHistory.create({
    data: {
      userId,
      sessionId: result.session.id,
      installationId,
      ip: ip ?? "Unknown",
      location: geo.location,
      device: deviceDetails.deviceLabel,
      country: geo.country,
      city: geo.city,
      browser: deviceDetails.browser,
      os: deviceDetails.os,
    },
  }).catch((error: unknown) => {
    console.error("Failed to create session history:", error);
  });

  await processLoginSecurity({
    userId,
    sessionId: result.session.id,
    ip,
    ua,
    uaHash,
    deviceId,
    deviceDetails,
    geo,
  }).catch((error: unknown) => {
    console.error("Failed to process login security:", error);
  });

  return {
    session: result.session,
    token,
    deviceAccountId,
    installationId,
    revokedCount: result.revokedCount,
  };
}


export type RevokeSessionAfterCookieFailureInput = {
  sessionId: string;
  userId: string;
  installationId: string;
  deviceAccountId: string;
};

/**
 * DB ONLY.
 *
 * Revokes exactly the newly created Session when credential delivery
 * fails. Uses the canonical parent lock order:
 * Installation -> DeviceAccount -> User -> Session.
 */
export async function revokeSessionAfterCookieFailure({
  sessionId,
  userId,
  installationId,
  deviceAccountId,
}: RevokeSessionAfterCookieFailureInput): Promise<void> {
  const now = new Date();

  await prisma.$transaction(
    async (tx) => {
      // 1. Lock Installation
      const installationRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "ClientInstallation"
          WHERE "id" = ${installationId}
          FOR UPDATE
        `,
      );

      if (
        installationRows.length !== 1 ||
        installationRows[0]!.id !== installationId
      ) {
        throw new Error(
          "Installation lock failed during cookie delivery cleanup",
        );
      }

      // 2. Lock DeviceAccount
      const deviceAccountRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "DeviceAccount"
          WHERE
            "id" = ${deviceAccountId}
            AND "installationId" = ${installationId}
            AND "userId" = ${userId}
          FOR UPDATE
        `,
      );

      if (
        deviceAccountRows.length !== 1 ||
        deviceAccountRows[0]!.id !== deviceAccountId
      ) {
        throw new Error(
          "DeviceAccount lock failed during cookie delivery cleanup",
        );
      }

      // 3. Lock User
      const userRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "User"
          WHERE "id" = ${userId}
          FOR UPDATE
        `,
      );

      if (
        userRows.length !== 1 ||
        userRows[0]!.id !== userId
      ) {
        throw new Error(
          "User lock failed during cookie delivery cleanup",
        );
      }

      // 4. Revoke only the exact newly created Session
      const revoked = await revokeSessionRows(
        { id: sessionId },
        "SESSION_COOKIE_DELIVERY_FAILURE",
        now,
        tx,
      );

      if (revoked.count > 0) {
        await createAuthEvent(tx, {
          type: AuthEventType.SESSION_REVOKED,
          userId,
          sessionId,
          installationId,
          meta: {
            reason: "SESSION_COOKIE_DELIVERY_FAILURE",
          },
        });
      }
    },
    {
      maxWait: 10_000,
      timeout: 10_000,
    },
  );
}


type CreateSessionTransactionInput = {
  userId: string;
  installationId: string;
  deviceAccountId: string;
  remember: boolean;
  tokenHash: string;
  now: Date;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  ip: string | null;
  uaHash: string | null;
  deviceId: string | null;
  deviceDetails: Awaited<
    ReturnType<typeof getClientContext>
  >["deviceDetails"];
  geo: Awaited<ReturnType<typeof getGeoDetailsFromIp>>;
};

async function createSessionTransaction({
  userId,
  installationId,
  deviceAccountId,
  remember,
  tokenHash,
  now,
  expiresAt,
  absoluteExpiresAt,
  ip,
  uaHash,
  deviceId,
  deviceDetails,
  geo,
}: CreateSessionTransactionInput): Promise<{
  session: IssuedSession;
  revokedCount: number;
}> {
  return prisma.$transaction(async (tx) => {
    // Lock order: Installation -> DeviceAccount -> User -> Session.

    // 1. Lock Installation.
    const installationRows = await tx.$queryRaw<
      Array<{ id: string }>
    >(
      Prisma.sql`
        SELECT "id"
        FROM "ClientInstallation"
        WHERE "id" = ${installationId}
        FOR UPDATE
      `,
    );

    if (installationRows.length === 0) {
      throw new SessionInfrastructureError(
        "INSTALLATION_NOT_FOUND",
      );
    }

    const installation =
      await tx.clientInstallation.findUnique({
        where: { id: installationId },
        select: { revokedAt: true },
      });

    if (!installation || installation.revokedAt !== null) {
      throw new SessionInfrastructureError(
        "INSTALLATION_REVOKED",
      );
    }

    // 2. Lock and validate DeviceAccount.
    const deviceAccountRows = await tx.$queryRaw<
      Array<{ id: string }>
    >(
      Prisma.sql`
        SELECT "id"
        FROM "DeviceAccount"
        WHERE
          "id" = ${deviceAccountId}
          AND "installationId" = ${installationId}
          AND "userId" = ${userId}
        FOR UPDATE
      `,
    );

    if (deviceAccountRows.length === 0) {
      throw new SessionInfrastructureError(
        "DEVICE_ACCOUNT_MISMATCH",
      );
    }

    // 3. Lock User and ensure it is still active.
    const userRows = await tx.$queryRaw<
      Array<{ id: string; tokenVersion: number }>
    >(
      Prisma.sql`
        SELECT "id", "tokenVersion"
        FROM "User"
        WHERE
          "id" = ${userId}
          AND "deletedAt" IS NULL
        FOR UPDATE
      `,
    );

    const user = userRows[0];

    if (!user) {
      throw new SessionInfrastructureError(
        "USER_NOT_AVAILABLE",
      );
    }

    // 4. Revoke previous sessions for this exact membership.
    const revoked = await revokeSessionRows(
      {
        deviceAccountId,
      },
      "SESSION_REPLACED",
      now,
      tx,
    );

    // 5. Create the new Session. Only safe columns are selected.
    const created = await tx.session.create({
      data: {
        userId,
        deviceAccountId,
        tokenHash,
        familyId: randomBytes(16).toString("hex"),
        tokenVersion: user.tokenVersion,

        remember,

        uaHash,
        deviceLabel: deviceDetails.deviceLabel,
        deviceId,
        country: geo.countryCode,
        device: deviceDetails.deviceLabel,
        ip,

        lastSeenAt: now,
        rotatedAt: now,
        expiresAt,
        absoluteExpiresAt,
      },
      select: {
        id: true,
        userId: true,
        remember: true,
        expiresAt: true,
        absoluteExpiresAt: true,
      },
    });

    if (revoked.count > 0) {
      await createAuthEvent(tx, {
        type: AuthEventType.SESSION_REPLACED,
        userId,
        sessionId: created.id,
        installationId,
        ip,
        country: geo.countryCode,
        uaHash,
        deviceId,
        meta: {
          revokedSessionCount: revoked.count,
          deviceAccountId,
        },
      });
    }

    await createAuthEvent(tx, {
      type: AuthEventType.LOGIN_SUCCESS,
      userId,
      sessionId: created.id,
      installationId,
      ip,
      country: geo.countryCode,
      uaHash,
      deviceId,
      meta: {
        device: deviceDetails.deviceLabel,
        deviceAccountId,
        remember,
      },
    });

    return {
      session: {
        id: created.id,
        userId: created.userId,
        deviceAccountId,
        installationId,
        remember: created.remember,
        expiresAt: created.expiresAt,
        absoluteExpiresAt: created.absoluteExpiresAt,
      },
      revokedCount: revoked.count,
    };
  });
}