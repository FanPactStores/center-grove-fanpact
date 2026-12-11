import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell } from "@/components/fanpact/CGAccountUI";
import { cgMyAdminRoleQuery } from "@/lib/cg-account-queries";
import {
  CG_DRIVE_DEMO_PHASES,
  CG_DRIVE_TIME_ZONE,
  driveCalendarPhase,
  driveDateLabel,
  type CGDriveDemoPhase,
} from "@/lib/cg-drive-phase";
import { cgSetDriveDemoPhase } from "@/lib/cg-drive-phase.functions";
import { cgDriveStatusKey, cgDriveStatusQuery, useCGDrive } from "@/lib/cg-drive-status";

export const Route = createFileRoute("/center-grove/_authed/admin/drive")({
  head: () => ({
    meta: [
      { title: "Pantry Drive dates — Center Grove × FanPact" },
      { name: "description", content: "Program admin view of the Pantry Drive dates and demo phase." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server function checks the admin role again itself.
  beforeLoad: async ({ context }) => {
    const isAdmin = await context.queryClient.fetchQuery(cgMyAdminRoleQuery(context.userId));
    if (!isAdmin) throw redirect({ to: "/center-grove/account" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(cgDriveStatusQuery),
  errorComponent: DriveAdminError,
  notFoundComponent: DriveAdminNotFound,
  component: DriveAdminPage,
});

function DriveAdminError({ error }: ErrorComponentProps) {
  return <CGAccountProblem message={error instanceof Error && error.message ? error.message : "Please try again."} />;
}

function DriveAdminNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

const LABELS: Record<CGDriveDemoPhase, string> = { auto: "Auto", before: "Before", open: "Open", closed: "Closed" };
const PHASE_WORDS = { before: "Before", open: "Open", closed: "Closed" } as const;

const central = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone: CG_DRIVE_TIME_ZONE }).format(
    new Date(iso),
  );

function DriveAdminPage() {
  const queryClient = useQueryClient();
  const { status, phase, now } = useCGDrive();
  const setPhase = useServerFn(cgSetDriveDemoPhase);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (next: CGDriveDemoPhase) => setPhase({ data: { phase: next } }),
    onMutate: () => setError(null),
    onError: (e) => setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) setError("This page is for program admins only.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: cgDriveStatusKey }),
  });

  if (!status) {
    return (
      <CGPageShell width="max-w-3xl" eyebrow="Program admin" title="Pantry Drive dates">
        <CGNotice tone="error">We couldn't load the drive. Please refresh to try again.</CGNotice>
      </CGPageShell>
    );
  }
  const { drive } = status;
  const row = "grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm";

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Program admin"
      title="Pantry Drive dates"
      intro="The drive's dates decide what every Center Grove page shows. Use the demo phase to preview each stage now."
    >
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}

      <CGCard title={drive.name}>
        <dl className="divide-y divide-border">
          <div className={row}><dt>Opens</dt><dd className="text-right font-semibold">{central(drive.opensAt)} Central</dd></div>
          <div className={row}><dt>Closes</dt><dd className="text-right font-semibold">{central(drive.closesAt)} Central</dd></div>
          <div className={row}><dt>Pickup estimate</dt><dd className="text-right font-semibold">{drive.pickupEstimate}</dd></div>
          <div className={row}><dt>Next drive opens</dt><dd className="text-right font-semibold">{drive.nextOpens ? driveDateLabel(drive.nextOpens) : "Not set"}</dd></div>
          <div className={row}><dt>Phase by the calendar today</dt><dd className="text-right font-semibold">{PHASE_WORDS[driveCalendarPhase(drive, now)]}</dd></div>
          <div className={row}><dt>Phase the site shows now</dt><dd className="text-right font-semibold" data-testid="cg-drive-shown-phase">{PHASE_WORDS[phase]}</dd></div>
        </dl>
      </CGCard>

      <CGCard title="Demo phase">
        <p className="text-sm text-muted-foreground">
          Auto follows the dates above. Before, Open and Closed force that stage for every visitor until you switch back to Auto.
        </p>
        <fieldset className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" disabled={save.isPending}>
          <legend className="sr-only">Demo phase</legend>
          {CG_DRIVE_DEMO_PHASES.map((option) => {
            const checked = drive.demoPhase === option;
            return (
              <label
                key={option}
                className="flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold"
                style={checked ? { borderColor: "var(--brand-accent)", background: "color-mix(in oklab, var(--brand-accent) 12%, transparent)" } : undefined}
              >
                <input type="radio" name="cg-demo-phase" value={option} checked={checked} onChange={() => save.mutate(option)} />
                {LABELS[option]}
              </label>
            );
          })}
        </fieldset>
        {save.isPending ? <p className="mt-3 text-sm text-muted-foreground">Saving…</p> : null}
      </CGCard>
    </CGPageShell>
  );
}
