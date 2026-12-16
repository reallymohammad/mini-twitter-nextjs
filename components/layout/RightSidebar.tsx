import { SearchBox } from "@/components/layout/SearchBox";

interface RightSidebarProps {
  locale: string;
  deviceAccountId?: string | null;
}

export default function RightSidebar({
  locale,
  deviceAccountId,
}: RightSidebarProps) {
  return (
    <aside className="w-full p-4 space-y-4">
      <SearchBox deviceAccountId={deviceAccountId} />
    </aside>
  );
}