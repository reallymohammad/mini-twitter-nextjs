//lib\session\slots.ts
import { AuthEventType, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import {
  ACCOUNT_SLOTS,
  MAX_ACCOUNTS_PER_INSTALLATION,
  isAccountSlot,
} from "./constants";

import type { AccountSlot } from "./types";

import { SessionInfrastructureError } from "./types";
import { createAuthEvent } from "./audit";

// ------------------------------------------
// ASSIGN DEVICE ACCOUNT SLOT
// ------------------------------------------

/**
 * Call only after successful user authentication.
 *
 * Installation Proof alone must never authorize this operation.
 *
 * NOTE: this function never changes the active-slot pointer. The
 * caller must activate the intended slot explicitly through
 * activateSlotCredentials().
 */
export async function assignDeviceAccountSlot(
  installationId: string,
  userId: string,
  now: Date = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    // Installation is always locked first.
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
      throw new SessionInfrastructureError(
        "INSTALLATION_NOT_FOUND",
      );
    }

    const installation =
      await tx.clientInstallation.findUnique({
        where: { id: installationId },
      });

    if (!installation) {
      throw new SessionInfrastructureError(
        "INSTALLATION_NOT_FOUND",
      );
    }

    if (installation.revokedAt !== null) {
      throw new SessionInfrastructureError(
        "INSTALLATION_REVOKED",
      );
    }

    // Lock the User to serialize slot assignment with
    // account deactivation/deletion.
    const activeUser = await tx.$queryRaw<
      Array<{ id: string }>
    >(
      Prisma.sql`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${userId}
          AND "deletedAt" IS NULL
        FOR UPDATE
      `,
    );

    if (activeUser.length === 0) {
      throw new SessionInfrastructureError(
        "USER_NOT_AVAILABLE",
      );
    }

    // Reuse an existing membership for this User.
    const existing = await tx.deviceAccount.findUnique({
      where: {
        installationId_userId: {
          installationId,
          userId,
        },
      },
    });

    if (existing) {
      return {
        deviceAccount: existing,
        created: false,
      };
    }

    const occupied = await tx.deviceAccount.findMany({
      where: { installationId },
      select: { slot: true },
    });

    if (
      occupied.length >= MAX_ACCOUNTS_PER_INSTALLATION
    ) {
      throw new SessionInfrastructureError(
        "ACCOUNT_LIMIT_REACHED",
      );
    }

    const occupiedSlots = new Set(
      occupied.map((item) => item.slot),
    );

    const freeSlot = ACCOUNT_SLOTS.find(
      (slot) => !occupiedSlots.has(slot),
    );

    if (!freeSlot) {
      throw new SessionInfrastructureError(
        "ACCOUNT_LIMIT_REACHED",
      );
    }

    const deviceAccount = await tx.deviceAccount.create({
      data: {
        installationId,
        userId,
        slot: freeSlot,
        createdAt: now,
      },
    });

    await createAuthEvent(tx, {
      type: AuthEventType.ACCOUNT_ADDED,
      userId,
      installationId,
      meta: {
        deviceAccountId: deviceAccount.id,
        slot: freeSlot,
      },
    });

    return {
      deviceAccount,
      created: true,
    };
  });
}

// ------------------------------------------
// GET DEVICE ACCOUNT BY SLOT
// ------------------------------------------

export async function getDeviceAccountBySlot(
  installationId: string,
  slot: AccountSlot,
) {
  if (!isAccountSlot(slot)) {
    return null;
  }

  return prisma.deviceAccount.findFirst({
    where: {
      installationId,
      slot,
      installation: {
        revokedAt: null,
      },
      user: {
        deletedAt: null,
      },
    },
  });
}

// ------------------------------------------
// LIST INSTALLATION ACCOUNTS
// ------------------------------------------

export async function listInstallationAccounts(
  installationId: string,
) {
  return prisma.deviceAccount.findMany({
    where: {
      installationId,
      installation: {
        revokedAt: null,
      },
      user: {
        deletedAt: null,
      },
    },
    orderBy: {
      slot: "asc",
    },
    select: {
      id: true,
      userId: true,
      slot: true,
      createdAt: true,
      user: {
        select: {
          username: true,
          fullName: true,
        },
      },
    },
  });
}