import { Outlet, createFileRoute } from "@tanstack/react-router";
import { CauseStoreFooter } from "@/components/fanpact/CauseStoreChrome";
import { CGStoreHeader } from "@/components/fanpact/CGStoreHeader";
import { CGDriveStrip } from "@/components/fanpact/CGDriveStrip";
import { cgDriveStatusQuery } from "@/lib/cg-drive-status";
import { cgSettingsQuery } from "@/lib/cg-settings";
import { STORES } from "@/data/stores";

export const Route = createFileRoute("/center-grove")({
  // The drive calendar never fails the page: an unreadable drive reads as "closed".
  loader: async ({ context }) => {
    // Neither read ever fails the page: no settings means nothing about leagues is shown.
    await Promise.all([
      context.queryClient.ensureQueryData(cgDriveStatusQuery),
      context.queryClient.ensureQueryData(cgSettingsQuery),
    ]);
  },
  component: CenterGroveLayout,
});

function CenterGroveLayout() {
  const store = STORES["center-grove"];
  return (
    <div data-store="center-grove" className="min-h-screen bg-[var(--surface)] text-foreground">
      <CGDriveStrip />
      <CGStoreHeader />
      <Outlet />
      <CauseStoreFooter store={store} />
    </div>
  );
}
