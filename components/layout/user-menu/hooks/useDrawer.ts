"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CLOSE_DURATION_MS = 220;

/** Open/close state with enter/exit animation for the mobile drawer. */
export function useDrawer() {
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const clearPending = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  useEffect(() => clearPending, [clearPending]);

  const openDrawer = useCallback(() => {
    clearPending();
    setOpen(true);
    setEntered(false);
    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;
      setEntered(true);
    });
  }, [clearPending]);

  const close = useCallback(() => {
    clearPending();
    setEntered(false);
    timeoutRef.current = setTimeout(() => {
      setOpen(false);
      timeoutRef.current = null;
    }, CLOSE_DURATION_MS);
  }, [clearPending]);

  return { open, entered, openDrawer, close };
}
