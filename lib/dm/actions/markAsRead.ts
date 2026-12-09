
"use server";

import { prisma } from "@/lib/prisma";
import { requireCurrentUserId } from "./helpers";

export async function markConversationAsRead(conversationId: string) {
  if (!conversationId) return null;

  // هویت کاربر را از نشست معتبر سمت سرور دریافت می‌کنیم
  const userId = await requireCurrentUserId();

  // بررسی تنظیمات رسید خواندن
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { showReadReceipts: true },
  });

  // اگر صراحتاً خاموش باشد، رسید ارسال نمی‌شود
  // نبودن رکورد تنظیمات یعنی مقدار پیش‌فرض true
  if (settings?.showReadReceipts === false) {
    return null;
  }

  const now = new Date();

  // فقط گفتگوی متعلق به کاربر و حذف‌نشده به‌روزرسانی می‌شود
  const updated = await prisma.userConversation.updateMany({
    where: {
      userId,
      conversationId,
      isDeleted: false,
    },
    data: {
      lastReadAt: now,
    },
  });

  // اگر کاربر عضو این گفتگو نباشد یا گفتگو حذف شده باشد
  if (updated.count === 0) {
    return null;
  }

  return { lastReadAt: now };
}
