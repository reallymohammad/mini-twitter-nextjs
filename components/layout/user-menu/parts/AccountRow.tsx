import type { SessionUser } from "../types";
import UserIdentity from "./UserIdentity";
import { SpinnerIcon } from "./icons";

interface AccountRowProps {
  session: SessionUser;
  disabled: boolean;
  switching: boolean;
  onSwitch: (sessionId: string) => void;
}

export default function AccountRow({
  session,
  disabled,
  switching,
  onSwitch,
}: AccountRowProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      aria-busy={switching}
      onClick={() => onSwitch(session.id)}
      className="flex w-full items-center gap-3 bg-background px-4 py-3 text-start transition-colors hover:bg-muted disabled:cursor-wait disabled:opacity-60"
    >
      <UserIdentity
        avatarUrl={session.avatarUrl}
        fullName={session.fullName}
        username={session.username}
        nameClassName="font-medium"
      />

      {switching && <SpinnerIcon />}
    </button>
  );
}
