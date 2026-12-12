import { Link, createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CGAccountProblem,
  CGCard,
  CGNotice,
  CGPageShell,
  cgButtonStyle,
} from "@/components/fanpact/CGAccountUI";
import { cgDecideChild, cgListPendingChildren } from "@/lib/cg-account.functions";
import { cgCatalogQuery, cgMyAdminScopeQuery, childSchoolLabel } from "@/lib/cg-account-queries";

const pendingQuery = queryOptions({
  queryKey: ["cg", "pending-children"],
  queryFn: async () => {
    const result = await cgListPendingChildren();
    if (!result.ok) throw new Error("This page is for program admins only.");
    return result.children;
  },
});

export const Route = createFileRoute("/center-grove/_authed/admin/approvals")({
  head: () => ({
    meta: [
      { title: "Pending children — Center Grove × FanPact" },
      { name: "description", content: "Program admin review of pending guardian and child links." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server functions check the admin role again themselves.
  beforeLoad: async ({ context }) => {
    // FanPact admins, and school admins (who see only their own school's children).
    const scope = await context.queryClient.fetchQuery(cgMyAdminScopeQuery(context.userId));
    if (!scope.isAdmin && scope.schools.length === 0) throw redirect({ to: "/center-grove/account" });
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(cgCatalogQuery),
      context.queryClient.ensureQueryData(pendingQuery),
    ]);
  },
  errorComponent: ApprovalsError,
  notFoundComponent: ApprovalsNotFound,
  component: ApprovalsPage,
});

function ApprovalsError({ error }: ErrorComponentProps) {
  return (
    <CGAccountProblem
      message={error instanceof Error && error.message ? error.message : "Please try again."}
    />
  );
}

function ApprovalsNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

function ApprovalsPage() {
  const queryClient = useQueryClient();
  const { data: catalog } = useSuspenseQuery(cgCatalogQuery);
  const { data: pending } = useSuspenseQuery(pendingQuery);
  const decide = useServerFn(cgDecideChild);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { childId: string; decision: "approve" | "reject" }) => decide({ data: input }),
    onMutate: () => setError(null),
    onError: (e) =>
      setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) setError("This page is for program admins only.");
      void queryClient.invalidateQueries({ queryKey: ["cg", "pending-children"] });
      void queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
    },
  });

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Program admin"
      title="Pending children"
      intro="These guardians had no family code and typed a name that is on the roster under a different email. Approve to verify the link, or reject it. Children whose family code was unlinked for a recheck are listed here too: approve to restore the link, or reject it. School admins see their own school's children only."
    >
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      <CGCard>
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing is waiting for review.</p>
        ) : (
          <ul className="divide-y divide-border">
            {pending.map((child) => {
              const busy = mutation.isPending && mutation.variables?.childId === child.id;
              return (
                <li key={child.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-base font-semibold">
                      {child.firstName} {child.lastName}
                    </div>
                    {child.recheck ? (
                      <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--destructive)" }}>
                        Family code unlinked - recheck requested
                      </div>
                    ) : null}
                    <div className="truncate text-sm text-muted-foreground">
                      Requested by {child.guardianEmail || "unknown email"} ·{" "}
                      {childSchoolLabel(catalog, child)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(child.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      style={cgButtonStyle}
                      onClick={() => mutation.mutate({ childId: child.id, decision: "approve" })}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => mutation.mutate({ childId: child.id, decision: "reject" })}
                    >
                      Reject
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CGCard>
      <Link to="/center-grove/account" className="text-sm font-semibold underline">
        Back to my account
      </Link>
    </CGPageShell>
  );
}
