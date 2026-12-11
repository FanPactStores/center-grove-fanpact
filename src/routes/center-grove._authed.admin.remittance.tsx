import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell } from "@/components/fanpact/CGAccountUI";
import { cgMyAdminRoleQuery } from "@/lib/cg-account-queries";
import { cgSchoolRemittance } from "@/lib/cg-remittance.functions";
import {
  cgefRemittanceCsv,
  cgefRemittanceFileName,
  remittanceCsv,
  remittanceFileName,
  type CGRemittanceGroup,
} from "@/lib/cg-schools";
import { usd } from "@/lib/format";

export const Route = createFileRoute("/center-grove/_authed/admin/remittance")({
  head: () => ({
    meta: [
      { title: "School remittance — Center Grove × FanPact" },
      { name: "description", content: "Program admin totals of the school share per school and drive quarter." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server function checks the admin role again itself.
  beforeLoad: async ({ context }) => {
    const isAdmin = await context.queryClient.fetchQuery(cgMyAdminRoleQuery(context.userId));
    if (!isAdmin) throw redirect({ to: "/center-grove/account" });
  },
  errorComponent: RemittanceError,
  notFoundComponent: RemittanceNotFound,
  component: RemittancePage,
});

function RemittanceError({ error }: ErrorComponentProps) {
  return <CGAccountProblem message={error instanceof Error && error.message ? error.message : "Please try again."} />;
}

function RemittanceNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

function downloadCsv(group: CGRemittanceGroup) {
  downloadFile(remittanceFileName(group), remittanceCsv(group));
}

function downloadFile(name: string, csv: string) {
  // The leading BOM lets spreadsheet apps read accents and symbols correctly.
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RemittancePage() {
  const load = useServerFn(cgSchoolRemittance);
  const report = useQuery({ queryKey: ["cg", "remittance"], queryFn: () => load(), staleTime: 0, gcTime: 0 });
  const groups = report.data?.ok ? report.data.groups : [];
  const cgef = report.data?.ok ? report.data.cgef : [];
  const quarters = [...new Set([...groups.map((g) => g.driveQuarter), ...cgef.map((g) => g.driveQuarter)])];

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Program admin"
      title="School remittance"
      intro="What paid Pantry Drive orders send to the Center Grove Education Foundation and to each school, per drive quarter. Demo accounts are left out."
    >
      {report.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {report.isError || (report.data && !report.data.ok) ? (
        <CGNotice tone="error">We couldn't load the remittance totals. Please refresh to try again.</CGNotice>
      ) : null}
      {quarters.map((quarter) => (
        <div key={quarter} className="space-y-4">
          <h2 className="font-display text-3xl tracking-tight">Drive quarter {quarter}</h2>
          {cgef
            .filter((g) => g.driveQuarter === quarter)
            .map((g) => (
              <CGCard key="cgef">
                <div data-testid="cg-remittance-cgef">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-2xl tracking-tight">Center Grove Education Foundation</h3>
                      <p className="text-xs text-muted-foreground">Payee: {g.payeeName}</p>
                    </div>
                    <div className="text-right">
                      <div className="font-display text-2xl tabular-nums" data-testid="cg-remittance-cgef-total">
                        {usd(g.total)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {g.orders} {g.orders === 1 ? "order" : "orders"}
                      </div>
                    </div>
                  </div>
                  <dl className="mt-4 divide-y divide-border border-t border-border">
                    {(
                      [
                        ["Shoppers with no designation", g.undesignated],
                        ["Families who chose the foundation", g.chosen],
                        ["Student-only children (20% share)", g.studentOnly],
                      ] as const
                    ).map(([label, amount]) => (
                      <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm">
                        <dt>{label}</dt>
                        <dd className="text-right font-semibold tabular-nums">{usd(amount)}</dd>
                      </div>
                    ))}
                  </dl>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => downloadFile(cgefRemittanceFileName(g), cgefRemittanceCsv(g))}
                  >
                    <Download className="h-4 w-4" />
                    Download CSV
                  </Button>
                </div>
              </CGCard>
            ))}
          {groups
            .filter((g) => g.driveQuarter === quarter)
            .map((group) => (
              <CGCard key={group.schoolSlug}>
                <div data-testid="cg-remittance-school" data-school={group.schoolSlug}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-2xl tracking-tight">{group.schoolName}</h3>
                      <p className="text-xs text-muted-foreground">Payee: {group.payeeName}</p>
                    </div>
                    <div className="text-right">
                      <div className="font-display text-2xl tabular-nums" data-testid="cg-remittance-total">
                        {usd(group.total)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {group.orders} {group.orders === 1 ? "order" : "orders"}
                      </div>
                    </div>
                  </div>
                  {group.activities.length > 0 ? (
                    <dl className="mt-4 divide-y divide-border border-t border-border">
                      {group.activities.map((a) => (
                        <div key={a.slug} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm">
                          <dt className="truncate">{a.name}</dt>
                          <dd className="text-right font-semibold tabular-nums">{usd(a.total)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="mt-3 text-sm text-muted-foreground">No school share yet this quarter.</p>
                  )}
                  <Button variant="outline" size="sm" className="mt-4" onClick={() => downloadCsv(group)}>
                    <Download className="h-4 w-4" />
                    Download CSV
                  </Button>
                </div>
              </CGCard>
            ))}
        </div>
      ))}
    </CGPageShell>
  );
}
