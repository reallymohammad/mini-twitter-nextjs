//app\[locale]\(main)\layout.tsx
import LeftSidebar from "@/components/layout/LeftSidebar";
import RightSidebar from "@/components/layout/RightSidebar";
import MobileBottomNav from "@/components/MobileBottomNav";

import { getCurrentAccountContext } from "@/lib/session";
import { getUnreadMessagesCount } from "@/lib/dm/queries";
import { getUnreadNotificationsCount } from "@/lib/notifications/actions";

export default async function MainLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  // دریافت Context حساب فعال از Session Core
  const accountContext = await getCurrentAccountContext();

  // فقط اطلاعات عمومی موردنیاز UI را به Client Component می‌فرستیم.
  const sidebarUser = accountContext
    ? {
        username: accountContext.user.username,
        fullName: accountContext.user.fullName,
        avatarUrl: accountContext.user.avatarUrl,
      }
    : null;

  // شمارنده‌ها فقط برای حساب احراز هویت‌شده واکشی می‌شوند.
  const [unreadDMs, unreadNotifications] = accountContext
  ? await Promise.all([
      getUnreadMessagesCount(accountContext.deviceAccountId),
      getUnreadNotificationsCount(accountContext.deviceAccountId),
    ])
  : [0, 0];

  const deviceAccountId =
    accountContext?.deviceAccountId ?? null;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex max-w-7xl">
        {/* Left Sidebar */}
        <aside className="hidden h-screen w-64 shrink-0 sticky top-0 overflow-y-auto border-r md:block">
          <LeftSidebar
            locale={locale}
            user={sidebarUser}
            deviceAccountId={deviceAccountId}
            unreadDMs={unreadDMs}
            unreadNotifications={unreadNotifications}
          />
        </aside>

        {/* Main Content */}
        <main className="min-w-0 max-w-2xl flex-1 border-r pb-16 md:pb-0">
          {children}
        </main>

        {/* Right Sidebar */}
        <aside className="hidden h-screen w-80 shrink-0 sticky top-0 overflow-y-auto lg:block">
<RightSidebar
  locale={locale}
  deviceAccountId={deviceAccountId}
/>
        </aside>
      </div>

      {/* Mobile Navigation */}
      <MobileBottomNav
        locale={locale}
        deviceAccountId={deviceAccountId}
        user={sidebarUser}
        unreadDMs={unreadDMs}
        unreadNotifications={unreadNotifications}
      />
    </div>
  );
}
