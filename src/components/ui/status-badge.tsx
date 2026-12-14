import { STATUS_LABELS, STATUS_STYLES } from "@/lib/format";
import type { CampaignStatus } from "@/lib/types";

export function StatusBadge({
  status,
  className = "",
}: {
  status: CampaignStatus;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-4 ${STATUS_STYLES[status]} ${className}`}
    >
      <span className="h-1 w-1 rounded-full bg-current" />
      {STATUS_LABELS[status]}
    </span>
  );
}
