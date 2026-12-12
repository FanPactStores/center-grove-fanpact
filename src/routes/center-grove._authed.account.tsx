import { Link, createFileRoute, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CGAddChild } from "@/components/fanpact/CGAddChild";
import {
  CGAccountProblem,
  CGCard,
  CGNotice,
  CGPageShell,
  CGStatusBadge,
  cgButtonStyle,
} from "@/components/fanpact/CGAccountUI";
import { CGDesignationForm } from "@/components/fanpact/CGDesignationForm";
import { CGDriveOrders } from "@/components/fanpact/CGDriveOrders";
import { CGChildSchoolForm } from "@/components/fanpact/CGChildSchoolForm";
import { CGChildConsent, CGChildSharing, CGStudentPicker } from "@/components/fanpact/CGStudents";
import { CGChildGuardians } from "@/components/fanpact/CGGuardians";
import { CGChildSummer, CGLeaguesOffNotice } from "@/components/fanpact/CGSummer";
import { useCGSettings } from "@/lib/cg-settings";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import { cgConfirmChildSchool } from "@/lib/cg-account.functions";
import {
  cgCatalogQuery,
  cgMeQuery,
  cgMyAdminScopeQuery,
  CGEF_NAME,
  childSchoolLabel,
  childShareLabel,
  describeDesignation,
  programTeams,
  type CGCatalog,
} from "@/lib/cg-account-queries";
import type { CGChildDTO } from "@/lib/cg-account-shared";
import { cgSignOut } from "@/lib/cg-auth";
import { CG_RECHECK_MESSAGE } from "@/lib/cg-claim";
import { CG_SCHOOL_REMINDER, needsSchoolConfirmation } from "@/lib/cg-schools";

export const Route = createFileRoute("/center-grove/_authed/account")({
  head: () => ({
    meta: [
      { title: "My account — Center Grove × FanPact" },
      { name: "description", content: "Your Center Grove guardian dashboard: children, schools and designation." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "My account — Center Grove × FanPact" },
      { property: "og:description", content: "Your Center Grove guardian dashboard and Pantry Drive order history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(cgCatalogQuery),
      context.queryClient.ensureQueryData(cgMeQuery),
    ]);
  },
  errorComponent: AccountError,
  notFoundComponent: AccountNotFound,
  component: AccountPage,
});

function AccountError({ error }: ErrorComponentProps) {
  return (
    <CGAccountProblem
      message={error instanceof Error && error.message ? error.message : "Please try again."}
    />
  );
}

function AccountNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

function AccountPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: catalog } = useSuspenseQuery(cgCatalogQuery);
  const { data: me } = useSuspenseQuery(cgMeQuery);
  // Checked live on every visit and sign-in, never taken from an earlier answer.
  const { data: adminScope } = useQuery(cgMyAdminScopeQuery(me.userId));
  const isAdmin = adminScope?.isAdmin;
  const isSchoolAdmin = adminScope !== undefined && !adminScope.isAdmin && adminScope.schools.length > 0;
  const [editingDesignation, setEditingDesignation] = useState(false);
  const [designationSaved, setDesignationSaved] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [showPayouts, setShowPayouts] = useState(false);
  const { set: designate } = useCGDesignation();

  const signOut = async () => {
    await cgSignOut(queryClient);
    void navigate({ to: "/center-grove/sign-in", replace: true });
  };

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Guardian dashboard"
      title={me.firstName ? `Hi, ${me.firstName}` : "My account"}
      intro={`Signed in as ${me.email}`}
    >
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Link to="/center-grove/pantry-drive" className="mr-auto text-sm font-semibold underline">
          My Pantry Drive list
        </Link>
        {isSchoolAdmin ? (
          <>
            <Link to="/center-grove/admin/approvals" className="text-sm font-semibold underline">
              Review pending children
            </Link>
            <Link to="/center-grove/admin/claim-codes" className="text-sm font-semibold underline">
              Family codes
            </Link>
            <Link to="/center-grove/admin/changes" className="text-sm font-semibold underline">
              School changes
            </Link>
          </>
        ) : null}
        {isAdmin === true ? (
          <>
            <Link to="/center-grove/admin/approvals" className="text-sm font-semibold underline">
              Review pending children
            </Link>
            <Link to="/center-grove/admin/claim-codes" className="text-sm font-semibold underline">
              Family codes
            </Link>
            <Link to="/center-grove/admin/roster" className="text-sm font-semibold underline">
              Private roster
            </Link>
            <Link to="/center-grove/admin/drive-products" className="text-sm font-semibold underline">
              Pantry Drive products
            </Link>
            <Link to="/center-grove/admin/drive" className="text-sm font-semibold underline">
              Pantry Drive dates
            </Link>
            <Link to="/center-grove/admin/remittance" className="text-sm font-semibold underline">
              School remittance
            </Link>
            <Link to="/center-grove/admin/settings" className="text-sm font-semibold underline">
              Storefront settings
            </Link>
            <Link to="/center-grove/admin/changes" className="text-sm font-semibold underline">
              Change log
            </Link>
            <Link to="/center-grove/admin/demo" className="text-sm font-semibold underline">
              Demo tools
            </Link>
          </>
        ) : null}
        <Button variant="outline" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </div>

      <CGCard title="Who you're supporting">
        {editingDesignation ? (
          <div className="space-y-3">
            <CGDesignationForm
              catalog={catalog}
              children={me.children}
              current={me.designation}
              onSaved={() => {
                setEditingDesignation(false);
                setDesignationSaved(true);
              }}
            />
            <Button variant="ghost" size="sm" onClick={() => setEditingDesignation(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <CGLeaguesOffNotice childId={null} />
            {designationSaved ? <CGNotice tone="success">Your designation is updated.</CGNotice> : null}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <div className="min-w-0">
                <div className="truncate text-base font-semibold">
                  {describeDesignation(me.designation, catalog, me.children, me.students)}
                </div>
                <div className="text-xs text-muted-foreground">
                  Your everyday and Pantry Drive contributions go here.
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => {
                  setDesignationSaved(false);
                  setEditingDesignation(true);
                }}
              >
                Change designation
              </Button>
            </div>
          </div>
        )}
      </CGCard>

      <CGCard title="My students">
        <p className="mb-4 text-sm text-muted-foreground">
          Family or a friend of a Center Grove student? Find them by name or enter the family's code, then switch
          between your students here.
        </p>
        <CGStudentPicker onPick={(d) => void designate(d)} />
      </CGCard>

      <CGCard title="Your children">
        {me.children.length === 0 ? (
          <p className="text-sm text-muted-foreground">You haven't added a child yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {me.children.map((child) => (
              <ChildRow key={child.id} child={child} catalog={catalog} />
            ))}
          </ul>
        )}
        <div className="mt-5 border-t border-border pt-5">
          {addingChild ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Add another child</h3>
              <CGAddChild catalog={catalog} onDone={() => setAddingChild(false)} />
              <Button variant="ghost" size="sm" onClick={() => setAddingChild(false)}>
                Close
              </Button>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setAddingChild(true)}>
              {me.children.length === 0 ? "Add your child" : "Add another child"}
            </Button>
          )}
        </div>
      </CGCard>

      <CGDriveOrders userId={me.userId} />

      <CGCard title="Payouts">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Connect a bank account to receive your share of contributions.
          </p>
          <Button style={cgButtonStyle} onClick={() => setShowPayouts(true)}>
            Set up payouts
          </Button>
          {showPayouts ? (
            <CGNotice>Coming soon: you'll receive an email to connect your bank through Stripe.</CGNotice>
          ) : null}
        </div>
      </CGCard>
    </CGPageShell>
  );
}

function ChildRow({ child, catalog }: { child: CGChildDTO; catalog: CGCatalog }) {
  const queryClient = useQueryClient();
  const confirmSchool = useServerFn(cgConfirmChildSchool);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Checked against the visitor's clock after the page has loaded (this page never renders on the server).
  const due = needsSchoolConfirmation(child, Date.now());
  const { settings, today } = useCGSettings();
  const hasSchool = !!child.schoolSlug && !!child.grade;
  const activityNames = programTeams(catalog, child.schoolSlug ?? "")
    .filter((a) => child.activities.includes(a.slug))
    .map((a) => a.name);

  const confirm = useMutation({
    mutationFn: () => confirmSchool({ data: { childId: child.id } }),
    onMutate: () => {
      setError(null);
      setMessage(null);
    },
    onError: (e) =>
      setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) {
        setError("Please choose a school and grade first.");
        return;
      }
      setMessage(`Thanks. ${child.firstName}'s school and grade are confirmed.`);
      void queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
    },
  });

  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0" data-testid="cg-child-row">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-base font-semibold">
              {child.firstName} {child.lastName}
            </span>
            <CGStatusBadge status={child.status} />
          </div>
          <div className="truncate text-sm text-muted-foreground">{childSchoolLabel(catalog, child)}</div>
          {hasSchool ? (
            <div className="text-xs text-muted-foreground">
              {child.firstName}'s 20% goes to {childShareLabel(catalog, child, { today, settings })}
              {activityNames.length > 0 ? ` · Activities: ${activityNames.join(", ")}` : ""}
            </div>
          ) : null}
        </div>
        {!editing && child.status !== "rejected" && child.payoutGuardian ? (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => {
              setMessage(null);
              setEditing(true);
            }}
          >
            {hasSchool ? "Change school, grade or 20%" : "Choose school"}
          </Button>
        ) : null}
      </div>
      {child.status === "pending" && child.recheck ? (
        <CGNotice>
          <span data-testid="cg-child-recheck">{CG_RECHECK_MESSAGE}</span>
        </CGNotice>
      ) : null}
      {child.status === "pending" && !child.recheck ? (
        <p className="text-xs text-muted-foreground">
          A program admin will confirm this link. Contributions are saved in the meantime.
        </p>
      ) : null}
      {child.status === "rejected" ? (
        <p className="text-xs text-muted-foreground">
          This link wasn't approved. Email info@fanpact.net if you think that's a mistake.
        </p>
      ) : null}
      {due && !editing && child.payoutGuardian ? (
        <CGNotice>
          <div className="space-y-2" data-testid="cg-school-reminder">
            <p className="font-semibold">{CG_SCHOOL_REMINDER}</p>
            <p className="text-xs">
              {hasSchool
                ? `Is ${child.firstName} still at ${childSchoolLabel(catalog, child)}?`
                : `Tell us which school ${child.firstName} attends so the school share reaches it. Until then it goes to the ${CGEF_NAME}.`}
            </p>
            <div className="flex flex-wrap gap-2">
              {hasSchool ? (
                <Button size="sm" disabled={confirm.isPending} style={cgButtonStyle} onClick={() => confirm.mutate()}>
                  {confirm.isPending ? "Saving…" : "Yes, still correct"}
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                {hasSchool ? "Update" : "Choose school"}
              </Button>
            </div>
          </div>
        </CGNotice>
      ) : null}
      {message ? <CGNotice tone="success">{message}</CGNotice> : null}
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {child.payoutGuardian ? <CGLeaguesOffNotice childId={child.id} /> : null}
      {!editing ? <CGChildSummer child={child} catalog={catalog} /> : null}
      {/* The personal link is for verified children; consent can be given while a child is still pending. */}
      {child.status === "verified" ? <CGChildSharing child={child} /> : null}
      {child.status === "verified" ? <CGChildGuardians child={child} /> : null}
      {child.status === "pending" && child.payoutGuardian ? <CGChildConsent child={child} /> : null}
      {editing ? (
        <CGChildSchoolForm
          catalog={catalog}
          child={child}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            setMessage(`Saved: ${saved.firstName} is at ${childSchoolLabel(catalog, saved)}.`);
          }}
        />
      ) : null}
    </li>
  );
}
