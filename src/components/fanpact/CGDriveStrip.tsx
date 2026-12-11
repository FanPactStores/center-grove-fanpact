import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { UpcomingEventsBanner } from "@/components/UpcomingEventsBanner";
import { driveStrip } from "@/lib/cg-drive-phase";
import { useCGDrive } from "@/lib/cg-drive-status";

/**
 * Center Grove only: the Pantry Drive strip above every page while the drive
 * is coming or open. While closed, the Upcoming Events banner returns.
 */
export function CGDriveStrip() {
  const { status, now } = useCGDrive();
  const strip = status ? driveStrip(status.drive, status.productCount, now) : null;
  if (!strip) return <UpcomingEventsBanner store="center-grove" />;

  const colors = strip.urgent
    ? { background: "var(--destructive)", color: "var(--destructive-foreground)" }
    : { background: "var(--brand)", color: "var(--brand-foreground)" };
  // Small text on charcoal: white reads better than the red accent.
  const accent = strip.urgent ? "var(--destructive-foreground)" : "var(--brand-foreground)";

  return (
    <Link
      to={strip.to === "drive" ? "/center-grove/pantry-drive" : "/center-grove/register"}
      className="block w-full border-b border-white/10"
      style={colors}
      data-testid="cg-drive-strip"
      data-urgent={strip.urgent ? "true" : "false"}
    >
      <span className="mx-auto flex max-w-7xl flex-wrap items-center justify-center flex-col gap-x-2 gap-y-0.5 px-4 sm:flex-row py-2.5 text-center text-sm lg:px-8">
        <span className="font-bold">{strip.lead}</span>
        {strip.middle ? (
          <>
            <span aria-hidden="true" className="hidden opacity-60 sm:inline">-</span>
            <span>{strip.middle}</span>
          </>
        ) : null}
        <span aria-hidden="true" className="hidden opacity-60 sm:inline">-</span>
        <span className="inline-flex items-center gap-1 font-bold underline underline-offset-2" style={{ color: accent }}>
          {strip.action}
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}
