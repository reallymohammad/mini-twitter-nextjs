
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import AuthPromptDialog from "@/components/auth/AuthPromptDialog";

type AuthPromptContextValue = {
  openAuthPrompt: (returnTo?: string) => void;
  closeAuthPrompt: () => void;
};

const AuthPromptContext =
  createContext<AuthPromptContextValue | null>(null);

function getSafeReturnPath(path: string): string {
  // فقط مسیر داخلی را قبول می‌کنیم؛ نه URL خارجی یا protocol-relative.
  if (!path.startsWith("/") || path.startsWith("//")) {
    return "/";
  }

  return path;
}

export function AuthPromptProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [returnTo, setReturnTo] = useState("/");

  const openAuthPrompt = useCallback((path?: string) => {
    const currentPath =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : "/";

    setReturnTo(getSafeReturnPath(path ?? currentPath));
    setOpen(true);
  }, []);

  const closeAuthPrompt = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <AuthPromptContext.Provider
      value={{ openAuthPrompt, closeAuthPrompt }}
    >
      {children}

      <AuthPromptDialog
        open={open}
        onClose={closeAuthPrompt}
        returnTo={returnTo}
      />
    </AuthPromptContext.Provider>
  );
}

export function useAuthPrompt() {
  const context = useContext(AuthPromptContext);

  if (!context) {
    throw new Error(
      "useAuthPrompt must be used within AuthPromptProvider",
    );
  }

  return context;
}
