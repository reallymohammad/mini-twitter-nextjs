
import "server-only";

import { cache } from "react";

import {
  FamilyRevocationLockError,
  readActiveSession,
} from "../lifecycle";

import type {
  AuthState,
  ValidatedSession,
} from "../types";

export type AccountGuardResult =
  | {
      status: "AUTHENTICATED";
      session: ValidatedSession;
    }
  | Exclude<AuthState, { status: "AUTHENTICATED" }>
  | {
      status: "ACCOUNT_MISMATCH";
    }
  | {
      status: "TEMPORARY_ERROR";
    };

export const readAccountSession = cache(
  async (accountId: string): Promise<AccountGuardResult> => {
    try {
      const auth = await readActiveSession();

      if (auth.status !== "AUTHENTICATED") {
        return auth;
      }

      if (auth.session.deviceAccountId !== accountId) {
        return { status: "ACCOUNT_MISMATCH" };
      }

      return {
        status: "AUTHENTICATED",
        session: auth.session,
      };
    } catch (error) {
      if (error instanceof FamilyRevocationLockError) {
        return { status: "TEMPORARY_ERROR" };
      }

      throw error;
    }
  },
);
