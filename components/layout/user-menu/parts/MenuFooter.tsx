import { useTranslations } from "next-intl";
import { PlusAvatarIcon } from "./icons";

interface MenuFooterProps {
  username: string;
  onAddAccount: () => void;
  onLogout: () => void;
}

export default function MenuFooter({
  username,
  onAddAccount,
  onLogout,
}: MenuFooterProps) {
  const t = useTranslations("userMenu");

  return (
    <>
      <button
        type="button"
        role="menuitem"
        onClick={onAddAccount}
        className="flex w-full items-center gap-3 bg-background px-4 py-3 text-start transition-colors hover:bg-muted"
      >
        <PlusAvatarIcon />
        <span className="text-sm font-medium">{t("addAccount")}</span>
      </button>

      <hr className="border-border" />

      <button
        type="button"
        role="menuitem"
        onClick={onLogout}
        className="w-full bg-background px-4 py-3 text-start text-sm font-medium transition-colors hover:bg-muted"
      >
        {t("logoutUser", { username })}
      </button>
    </>
  );
}
