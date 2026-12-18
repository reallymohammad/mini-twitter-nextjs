import UserAvatar from "./UserAvatar";

interface UserIdentityProps {
  avatarUrl: string | null | undefined;
  fullName: string;
  username: string;
  nameClassName?: string;
}

/** Avatar + full name + @username, used by triggers, headers and account rows. */
export default function UserIdentity({
  avatarUrl,
  fullName,
  username,
  nameClassName = "font-bold",
}: UserIdentityProps) {
  return (
    <>
      <UserAvatar avatarUrl={avatarUrl} />

      <div className="min-w-0 flex-1 text-start">
        <p className={`truncate text-sm leading-tight ${nameClassName}`}>
          {fullName}
        </p>
        <p className="truncate text-xs text-muted-foreground">@{username}</p>
      </div>
    </>
  );
}
