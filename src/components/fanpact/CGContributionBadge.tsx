import { useDesignation } from "@/lib/designation";
import { cgCurrentDesignation } from "@/lib/cg-designation";
import { cgDesigneeShortName } from "@/lib/cg-drive-phase";
import { usd } from "@/lib/format";
import { useCGSettings } from "@/lib/cg-settings";

/** Center Grove everyday product cards: "+$3.75 to CGEF" instead of "+$3.75". */
export function CGContributionBadge({ amount }: { amount: number }) {
  const { leaguesOff } = useCGSettings();
  const designation = cgCurrentDesignation(useDesignation("center-grove").designation, [], undefined, { leaguesOff });
  return (
    <div
      className="absolute bottom-3 right-3 max-w-[calc(100%-1.5rem)] truncate rounded-md px-2 py-1 text-[10px] font-bold tabular-nums shadow"
      style={{ background: "var(--community)", color: "var(--community-foreground)" }}
      data-testid="cg-contribution-badge"
    >
      +{usd(amount)} to {cgDesigneeShortName(designation.name)}
    </div>
  );
}
