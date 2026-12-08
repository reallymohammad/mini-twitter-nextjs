//lib\session\installation.ts
import { AuthEventType, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import {
  INSTALLATION_LAST_SEEN_UPDATE_MS,
} from "./constants";

import {
  generateInstallationProof,
  hashInstallationProof,
  isWellFormedInstallationProof,
  isWellFormedToken,
  hashToken,
} from "./crypto";

import { classifySession } from "./validation";
import { createAuthEvent } from "./audit";
import { SESSION_AUTH_SELECT } from "./types";

import type { InstallationInfo } from "./types";

type RecoveryResult =
  | {
      status: "RECOVERED";
      installation: InstallationInfo;
      proof: string;
    }
  | { status: "NONE" }
  | { status: "RETRY" }
  | { status: "CONFLICT" };

const INSTALLATION_INFO_SELECT = {
  id: true,
  createdAt: true,
  lastSeenAt: true,
} satisfies Prisma.ClientInstallationSelect;

/**
 * Recovery needs the stored proofHash ONLY to detect a concurrent
 * Proof change. It never leaves this module.
 */
const RECOVERY_SELECT = {
  ...SESSION_AUTH_SELECT,
  deviceAccount: {
    select: {
      ...SESSION_AUTH_SELECT.deviceAccount.select,
      installation: {
        select: {
          id: true,
          revokedAt: true,
          proofHash: true,
        },
      },
    },
  },
} satisfies Prisma.SessionSelect;

// ------------------------------------------
// FIND INSTALLATION BY PROOF
// ------------------------------------------

export async function findInstallationByProof(
  proof: string | null | undefined,
  now: Date = new Date(),
): Promise<InstallationInfo | null> {
  if (!isWellFormedInstallationProof(proof)) {
    return null;
  }

  const proofHash = hashInstallationProof(proof);

  return prisma.$transaction(async (tx) => {
    // Lock the Installation so a concurrent revocation cannot
    // interleave with the lastSeenAt refresh below.
    const locked = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`
        SELECT "id"
        FROM "ClientInstallation"
        WHERE "proofHash" = ${proofHash}
        FOR UPDATE
      `,
    );

    if (locked.length === 0) {
      return null;
    }

    const installation =
      await tx.clientInstallation.findUnique({
        where: { id: locked[0]!.id },
        select: {
          id: true,
          createdAt: true,
          lastSeenAt: true,
          revokedAt: true,
        },
      });

    if (!installation || installation.revokedAt !== null) {
      return null;
    }

    const staleBefore = new Date(
      now.getTime() - INSTALLATION_LAST_SEEN_UPDATE_MS,
    );

    if (installation.lastSeenAt < staleBefore) {
      return tx.clientInstallation.update({
        where: { id: installation.id },
        data: { lastSeenAt: now },
        select: INSTALLATION_INFO_SELECT,
      });
    }

    return {
      id: installation.id,
      createdAt: installation.createdAt,
      lastSeenAt: installation.lastSeenAt,
    };
  });
}

// ------------------------------------------
// RECOVER INSTALLATION FROM VALID SESSIONS
// ------------------------------------------

export async function recoverInstallationFromSessions(
  rawTokens: unknown[],
  now: Date = new Date(),
): Promise<RecoveryResult> {
  const tokenHashes = [
    ...new Set(
      rawTokens
        .filter(isWellFormedToken)
        .map(hashToken),
    ),
  ];

  if (tokenHashes.length === 0) {
    return { status: "NONE" };
  }

  // Find Sessions holding the presented tokens. Their final validity
  // is re-checked inside the transaction.
  const candidates = await prisma.session.findMany({
    where: {
      tokenHash: { in: tokenHashes },
      revokedAt: null,
      expiresAt: { gt: now },
      absoluteExpiresAt: { gt: now },
      deviceAccountId: { not: null },
    },
    select: RECOVERY_SELECT,
  });

  const validCandidates = candidates.filter(
    (session) => classifySession(session, now) === "VALID",
  );

  if (validCandidates.length === 0) {
    return { status: "NONE" };
  }

  const installationIds = [
    ...new Set(
      validCandidates.map(
        (session) => session.deviceAccount!.installationId,
      ),
    ),
  ];

  // Valid tokens from several Installations: never pick one
  // automatically.
  if (installationIds.length !== 1) {
    return { status: "CONFLICT" };
  }

  const installationId = installationIds[0];

  if (!installationId) {
    return { status: "NONE" };
  }

  const initialProofHash =
    validCandidates[0]!.deviceAccount!.installation.proofHash;

  return prisma.$transaction(async (tx) => {
    // Lock order: Installation first, then Sessions. This matches
    // account removal and revocation paths.
    const lockedInstallation =
      await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`
          SELECT "id"
          FROM "ClientInstallation"
          WHERE "id" = ${installationId}
          FOR UPDATE
        `,
      );

    if (lockedInstallation.length === 0) {
      return { status: "NONE" as const };
    }

    const installation =
      await tx.clientInstallation.findUnique({
        where: { id: installationId },
        select: {
          id: true,
          revokedAt: true,
          proofHash: true,
        },
      });

    if (!installation || installation.revokedAt !== null) {
      return { status: "NONE" as const };
    }

    // Another request already replaced the Proof: this request must
    // not issue yet another one.
    if (installation.proofHash !== initialProofHash) {
      return { status: "RETRY" as const };
    }

    await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`
        SELECT "id"
        FROM "Session"
        WHERE "tokenHash" IN (${Prisma.join(tokenHashes)})
        ORDER BY "id"
        FOR UPDATE
      `,
    );

    const currentSessions = await tx.session.findMany({
      where: {
        tokenHash: { in: tokenHashes },
      },
      select: SESSION_AUTH_SELECT,
    });

    const currentlyValid = currentSessions.filter(
      (session) => classifySession(session, now) === "VALID",
    );

    if (currentlyValid.length === 0) {
      return { status: "NONE" as const };
    }

    const currentInstallationIds = [
      ...new Set(
        currentlyValid.map(
          (session) => session.deviceAccount!.installationId,
        ),
      ),
    ];

    if (
      currentInstallationIds.length !== 1 ||
      currentInstallationIds[0] !== installationId
    ) {
      return { status: "CONFLICT" as const };
    }

    const proof = generateInstallationProof();
    const proofHash = hashInstallationProof(proof);

    const updatedInstallation =
      await tx.clientInstallation.update({
        where: { id: installationId },
        data: {
          proofHash,
          lastSeenAt: now,
        },
        select: INSTALLATION_INFO_SELECT,
      });

    return {
      status: "RECOVERED" as const,
      installation: updatedInstallation,
      proof,
    };
  });
}

// ------------------------------------------
// CREATE NEW INSTALLATION
// ------------------------------------------

// Call only after successful authentication.
// A Proof alone never authorizes access to private data.
export async function createInstallation(
  now: Date = new Date(),
): Promise<{ installation: InstallationInfo; proof: string }> {
  const proof = generateInstallationProof();
  const proofHash = hashInstallationProof(proof);

  const installation = await prisma.$transaction(
    async (tx) => {
      const created = await tx.clientInstallation.create({
        data: {
          proofHash,
          lastSeenAt: now,
        },
        select: INSTALLATION_INFO_SELECT,
      });

      await createAuthEvent(tx, {
        type: AuthEventType.INSTALLATION_CREATED,
        installationId: created.id,
        meta: {
          source: "authenticated_login",
        },
      });

      return created;
    },
  );

  return {
    installation,
    proof,
  };
}

// ------------------------------------------
// RESOLVE INSTALLATION
// ------------------------------------------

export async function resolveInstallation(
  proof: string | null | undefined,
  rawSessionTokens: unknown[],
  now: Date = new Date(),
) {
  const existing = await findInstallationByProof(
    proof,
    now,
  );

  if (existing) {
    return {
      status: "FOUND" as const,
      installation: existing,
      proof: null,
    };
  }

  const recovery = await recoverInstallationFromSessions(
    rawSessionTokens,
    now,
  );

  if (recovery.status === "RECOVERED") {
    return {
      status: "FOUND" as const,
      installation: recovery.installation,
      proof: recovery.proof,
    };
  }

  if (recovery.status === "CONFLICT") {
    return {
      status: "CONFLICT" as const,
    };
  }

  if (recovery.status === "RETRY") {
    return {
      status: "RETRY" as const,
    };
  }

  // A new Installation is never created automatically; only after
  // successful authentication.
  return {
    status: "NOT_FOUND" as const,
  };
}