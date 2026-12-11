import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { cgDriveCounterKey } from "@/components/fanpact/CGDriveCounter";
import { cgDriveCounterAdmin, cgSetDriveCounter } from "@/lib/cg-drive-counter.functions";
import { usd } from "@/lib/format";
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

      <CounterSettings />
    </CGPageShell>
  );
}

const counterAdminKey = ["cg", "drive-counter-admin"] as const;

/** The public "raised this drive" counter: when the amount appears, and whether demo orders count (demos only). */
function CounterSettings() {
  const queryClient = useQueryClient();
  const load = useServerFn(cgDriveCounterAdmin);
  const saveSettings = useServerFn(cgSetDriveCounter);
  const settings = useQuery({ queryKey: counterAdminKey, queryFn: () => load(), staleTime: 0 });
  const [threshold, setThreshold] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (next: { threshold: number; includeDemo: boolean }) => saveSettings({ data: next }),
    onMutate: () => {
      setError(null);
      setSaved(false);
    },
    onError: (e) => setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) setError("This page is for program admins only.");
    },
    // "Saved" appears once the page shows the stored values again.
    onSettled: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: counterAdminKey }),
        queryClient.invalidateQueries({ queryKey: cgDriveCounterKey }),
      ]);
      if (result?.ok) setSaved(true);
    },
  });

  if (settings.isPending) {
    return (
      <CGCard title="Contribution counter">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </CGCard>
    );
  }
  if (settings.isError) {
    return (
      <CGCard title="Contribution counter">
        <CGNotice tone="error">We couldn't load the counter settings. Please refresh to try again.</CGNotice>
      </CGCard>
    );
  }
  const current = settings.data;
  const value = threshold ?? String(current.threshold);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(value);
    if (value.trim() === "" || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
      return setError("Enter the threshold as a dollar amount, such as 500.");
    }
    save.mutate({ threshold: amount, includeDemo: current.includeDemo });
  };

  return (
    <CGCard title="Contribution counter">
      <p className="text-sm text-muted-foreground">
        Families see how much this drive has raised once the total reaches the threshold. Below it they see "Be one of
        the first families to join this drive."
      </p>
      <p className="mt-3 text-sm font-semibold" data-testid="cg-counter-admin-total">
        Counted so far: {usd(current.total)} from {current.families} {current.families === 1 ? "family" : "families"}
        {current.includeDemo ? " (demo orders included)" : ""}
      </p>
      {error ? <div className="mt-3"><CGNotice tone="error">{error}</CGNotice></div> : null}
      {saved ? <div className="mt-3"><CGNotice tone="success">Counter settings saved.</CGNotice></div> : null}
      <form onSubmit={submit} className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:max-w-sm">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="cg-counter-threshold">Show the amount from ($)</Label>
          <Input
            id="cg-counter-threshold"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={value}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={save.isPending} style={cgButtonStyle}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </form>
      <label className="mt-5 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border px-4 py-3 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          // Shows the new choice at once; the saved value takes over when the save has finished.
          checked={save.isPending && save.variables ? save.variables.includeDemo : current.includeDemo}
          disabled={save.isPending}
          onChange={(e) => save.mutate({ threshold: current.threshold, includeDemo: e.target.checked })}
        />
        <span>
          <span className="block font-semibold">Include demo orders in the counter (demo only)</span>
          <span className="block text-xs text-muted-foreground">
            For demonstrations. Leave off for the real drive: demo orders never count toward reports or payouts.
          </span>
        </span>
      </label>
    </CGCard>
  );
}
