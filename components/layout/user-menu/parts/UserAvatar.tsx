import Image from "next/image";

export default function UserAvatar({
  avatarUrl,
}: {
  avatarUrl: string | null | undefined;
}) {
  if (avatarUrl) {
    return (
      <Image
        src={avatarUrl}
        alt=""
        width={36}
        height={36}
        className="shrink-0 rounded-full object-cover"
      />
    );
  }

  return <div className="size-9 shrink-0 rounded-full bg-muted" />;
}
