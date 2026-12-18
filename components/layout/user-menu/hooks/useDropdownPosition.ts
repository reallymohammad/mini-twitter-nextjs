"use client";

import { useEffect, useState, type RefObject } from "react";

export type DropdownCoords = {
  bottom: number;
  inlineStart: number;
  width: number;
  isRtl: boolean;
};

/** Keeps a fixed-position dropdown anchored above its trigger in either text direction. */
export function useDropdownPosition(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
) {
  const [coords, setCoords] = useState<DropdownCoords | null>(null);

  useEffect(() => {
    if (!open) return;

    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const isRtl = document.documentElement.dir === "rtl";

      setCoords({
        bottom: window.innerHeight - rect.top + 8,
        inlineStart: isRtl ? window.innerWidth - rect.right : rect.left,
        width: rect.width,
        isRtl,
      });
    };

    update();

    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, triggerRef]);

  return coords;
}
