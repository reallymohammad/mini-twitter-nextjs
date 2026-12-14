"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getConversationBlockStatus } from "@/lib/dm/actions";
import type { BlockStatus } from "./types";

export function useBlockStatus(accountId: string, conversationId: string) {
  const [blockStatus, setBlockStatus] = useState<BlockStatus>("checking");
  const [blockCheckVersion, setBlockCheckVersion] = useState(0);
  const blockCheckRequestRef = useRef(0);

  const retryBlockCheck = useCallback(() => {
    setBlockCheckVersion((version) => version + 1);
  }, []);

  const forceBlock = useCallback(() => {
    blockCheckRequestRef.current += 1;
    setBlockStatus("blocked");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++blockCheckRequestRef.current;
    const isStale = () =>
      cancelled || requestId !== blockCheckRequestRef.current;

    setBlockStatus("checking");

    void getConversationBlockStatus(accountId, conversationId)
      .then(({ blocked }) => {
        if (!isStale()) setBlockStatus(blocked ? "blocked" : "allowed");
      })
      .catch((error) => {
        console.error("[DM] Could not check block status:", error);
        if (!isStale()) setBlockStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [accountId, conversationId, blockCheckVersion]);

  return { blockStatus, retryBlockCheck, forceBlock };
}
