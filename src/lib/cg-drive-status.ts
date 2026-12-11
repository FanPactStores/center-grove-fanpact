import { useEffect, useState } from "react";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { cgDriveStatus } from "./cg-drive-phase.functions";
import { drivePhase, type CGDrivePhase } from "./cg-drive-phase";

export const cgDriveStatusKey = ["cg", "drive-status"] as const;

/** The drive calendar for every Center Grove page. A failed read is null: the site then looks as it does while closed. */
export const cgDriveStatusQuery = queryOptions({
  queryKey: cgDriveStatusKey,
  staleTime: 60_000,
  queryFn: async () => {
    try {
      return await cgDriveStatus();
    } catch {
      return null;
    }
  },
});

/**
 * The drive, its phase and the current time. The first render uses the server's
 * clock (so the page matches what the server sent); it then follows this device, minute by minute.
 */
export function useCGDrive() {
  const { data } = useSuspenseQuery(cgDriveStatusQuery);
  const [now, setNow] = useState(() => (data ? Date.parse(data.serverNow) : 0));
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const phase: CGDrivePhase = data ? drivePhase(data.drive, now) : "closed";
  return { status: data, phase, now };
}
