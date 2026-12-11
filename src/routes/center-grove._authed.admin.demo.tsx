import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell } from "@/components/fanpact/CGAccountUI";
import { cgMyAdminRoleQuery } from "@/lib/cg-account-queries";
import { CG_DEMO_EMAIL_PREFIX, CG_DEMO_KIND_LABEL, type CGDemoKind, type CGDemoSummary } from "@/lib/cg-demo";
import { cgDemoDataSummary, cgResetDemoData } from "@/lib/cg-demo.functions";

export const Route = createFileRoute("/center-grove/_authed/admin/demo")({
  head: () => ({
    meta: [
      { title: "Demo tools — Center Grove × FanPact" },
      { name: "description", content: "Program admin tools for the Center Grove demo accounts." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server functions check the admin role again themselves.
  beforeLoad: async ({ context }) => {
    const isAdmin = await context.queryClient.fetchQuery(cgMyAdminRoleQuery(context.userId));
    if (!isAdmin) throw redirect({ to: "/center-grove/account" });
  },
  errorComponent: DemoAdminError,
  notFoundComponent: DemoAdminNotFound,
  component: DemoAdminPage,
});

function DemoAdminError({ error }: ErrorComponentProps) {
  return <CGAccountProblem message={error instanceof Error && error.message ? error.message : "Please try again."} />;
}

function DemoAdminNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

const ROWS: CGDemoKind[] = ["children", "teamChanges", "savedStudents", "designations", "driveLists", "driveOrders"];
const summaryKey = ["cg", "demo-summary"] as const;

function Counts({ summary }: { summary: CGDemoSummary }) {
  return (
    <dl className="divide-y divide-border">
      {ROWS.map((kind) => (
        <div key={kind} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm">
          <dt>{CG_DEMO_KIND_LABEL[kind]}</dt>
          <dd className="text-right font-semibold tabular-nums" data-testid={`cg-demo-count-${kind}`}>
            {summary.counts[kind]}
          </dd>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm font-semibold">
        <dt>Total</dt>
        <dd className="text-right tabular-nums" data-testid="cg-demo-count-total">{summary.total}</dd>
      </div>
    </dl>
  );
}

function DemoAdminPage() {
  const loadSummary = useServerFn(cgDemoDataSummary);
  const runReset = useServerFn(cgResetDemoData);
  const [confirming, setConfirming] = useState(false);
  const [removed, setRemoved] = useState<CGDemoSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const summary = useQuery({ queryKey: summaryKey, queryFn: () => loadSummary(), staleTime: 0, gcTime: 0 });
  const reset = useMutation({
    mutationFn: () => runReset(),
    onMutate: () => {
      setError(null);
      setRemoved(null);
    },
    onError: (e) => setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (result.ok) setRemoved(result.summary);
      else setError("This page is for program admins only.");
    },
    onSettled: () => {
      setConfirming(false);
      void summary.refetch();
    },
  });

  const current = summary.data?.ok ? summary.data.summary : null;

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Program admin"
      title="Demo tools"
      intro={`Demo accounts are the logins whose email starts with ${CG_DEMO_EMAIL_PREFIX}. They are left out of reports, contribution totals and payouts.`}
    >
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {removed ? (
        <CGNotice tone="success">
          <span data-testid="cg-demo-removed">
            Demo data reset. Removed {removed.total} {removed.total === 1 ? "record" : "records"} from {removed.accounts}{" "}
            demo {removed.accounts === 1 ? "account" : "accounts"}: {ROWS.map((kind) => `${removed.counts[kind]} ${CG_DEMO_KIND_LABEL[kind].toLowerCase()}`).join(", ")}. The logins were kept.
          </span>
        </CGNotice>
      ) : null}

      <CGCard title="Demo data right now">
        {summary.isPending ? (
          <p className="text-sm text-muted-foreground">Counting…</p>
        ) : current ? (
          <>
            <p className="text-sm text-muted-foreground" data-testid="cg-demo-accounts">
              {current.accounts} demo {current.accounts === 1 ? "account" : "accounts"} registered.
            </p>
            <div className="mt-3"><Counts summary={current} /></div>
          </>
        ) : (
          <CGNotice tone="error">We couldn't count the demo data. Please refresh to try again.</CGNotice>
        )}
      </CGCard>

      <CGCard title="Reset demo data">
        <p className="text-sm text-muted-foreground">
          Deletes the children (with their school selections), team changes, designations, saved drive lists and drive orders of demo accounts only, so the
          demo can be run again from the start. Demo logins and the roster are kept. Real accounts are never touched.
        </p>
        {confirming ? (
          <div className="mt-4 rounded-xl border border-destructive/40 p-4" role="alertdialog" aria-label="Confirm reset">
            <p className="text-sm font-semibold">
              Delete {current ? `${current.total} ${current.total === 1 ? "record" : "records"}` : "all records"} for demo
              accounts? This can't be undone.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="destructive" disabled={reset.isPending} onClick={() => reset.mutate()}>
                {reset.isPending ? "Resetting…" : "Yes, reset demo data"}
              </Button>
              <Button variant="outline" disabled={reset.isPending} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button className="mt-4" variant="destructive" onClick={() => setConfirming(true)}>
            Reset demo data
          </Button>
        )}
      </CGCard>
    </CGPageShell>
  );
}
