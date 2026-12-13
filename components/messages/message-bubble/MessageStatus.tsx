
"use client";

import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface MessageStatusProps {
  isMine: boolean;
  isSeen?: boolean;
  /**
   * اگر تنظیمات حریم خصوصی در کلاینت در دسترس باشد،
   * در صورت false بودن، حتی اگر پیام خوانده شده باشد تیک دوم نمایش داده نمی‌شود.
   * پیش‌فرض true در نظر گرفته شده است.
   */
  showReadReceipts?: boolean;
  sendStatus?: "sending" | "failed";
  className?: string;
}

export default function MessageStatus({
  isMine,
  isSeen = false,
  showReadReceipts = true,
  sendStatus,
  className,
}: MessageStatusProps) {
  const t = useTranslations("Settings.Messages");

  if (!isMine) return null;

  // پیام در حال ارسال
  if (sendStatus === "sending") {
    return (
      <span
        className={cn("inline-flex items-center select-none", className)}
        title="Sending"
        aria-label="Sending"
      >
        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
      </span>
    );
  }

  // ارسال پیام ناموفق بوده است
  if (sendStatus === "failed") {
    return (
      <span
        className={cn("inline-flex items-center select-none", className)}
        title="Failed to send"
        aria-label="Failed to send"
      >
        <AlertCircle className="h-3.5 w-3.5 text-red-500" />
      </span>
    );
  }

  // منطق قبلی Read Receipts بدون تغییر
  const shouldShowDoubleCheck = isSeen && showReadReceipts;

  return (
    <span
      className={cn("inline-flex items-center select-none", className)}
      title={shouldShowDoubleCheck ? t("seen") : t("sent")}
      aria-label={shouldShowDoubleCheck ? t("seen") : t("sent")}
    >
      {shouldShowDoubleCheck ? (
        <CheckCheck className="h-3.5 w-3.5 text-sky-500 animate-in fade-in-50 duration-200" />
      ) : (
        <Check className="h-3.5 w-3.5 text-muted-foreground" />
      )}
    </span>
  );
}
