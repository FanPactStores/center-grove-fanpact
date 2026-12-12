import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/**
 * Daily: Center Grove's automatic summer changes (switch back after a league's
 * season ends, and the yearly switch for "Do this automatically every summer").
 * Called only by the managed schedule; returns counts, never a child.
 */
export const Route = createFileRoute("/api/public/jobs/cg-summer")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { runSummerSchedule } = await import("@/lib/cg-summer.server");
        try {
          return Response.json({ ok: true, ...(await runSummerSchedule()) });
        } catch (cause) {
          console.error("[cg] summer schedule failed", cause instanceof Error ? cause.message : cause);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
