"use client";

import UserMenuDesktop from "./user-menu/UserMenuDesktop";
import UserMenuMobile from "./user-menu/UserMenuMobile";
import type { UserMenuProps } from "./user-menu/types";

export default function UserMenu({ variant = "desktop", ...props }: UserMenuProps) {
  return variant === "mobile" ? (
    <UserMenuMobile {...props} />
  ) : (
    <UserMenuDesktop {...props} />
  );
}
