import { Link, createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell } from "@/components/fanpact/CGAccountUI";
import { cgMyAdminScopeQuery } from "@/lib/cg-account-queries";
import { cgChangeLog } from "@/lib/cg-summer.functions";
import { getCGSchool } from "@/data/center-grove-schools";
import { CG_CHANGE_LOG_FILTERS, changeLogFilter } from "@/lib/cg-summer";

export const Route = createFileRoute("/center-grove/_authed/admin/changes")({
  head: () => ({
    meta: [
      { title: "Change log — Center Grove × FanPact" },
      {
        name: "description",
        content:
          "Admin view of changes to family designations and to children's school, grade and 20%.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  // "Families" or "Children"; anything else shows both.
  validateSearch: (search: Record<string, unknown>): { show?: string } => {
    const show = search["show"];
    return typeof show === "string" && show ? { show } : {};
  },
  // Page-level check only; the server function checks the admin role again itself.
  beforeLoad: async ({ context }) => {
    const scope = await context.queryClient.fetchQuery(cgMyAdminScopeQuery(context.userId));
    if (!scope.isAdmin && scope.schools.length === 0)
      throw redirect({ to: "/center-grove/account" });
  },
  errorComponent: ChangesError,
  notFoundComponent: ChangesNotFound,
  component: ChangesPage,
});

function ChangesError({ error }: ErrorComponentProps) {
  return (
    <CGAccountProblem
      message={error instanceof Error && error.message ? error.message : "Please try again."}
    />
  );
}

function ChangesNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Chicago",
  }).format(new Date(iso));

function ChangesPage() {
  const load = useServerFn(cgChangeLog);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const filter = changeLogFilter(Route.useSearch().show);
  const navigate = Route.useNavigate();
  const log = useQuery({
    queryKey: ["cg", "change-log", search],
    queryFn: () => load({ data: { search } }),
    staleTime: 0,
  });
  const data = log.data;
  const fanpact = data?.ok === true && data.role === "fanpact_admin";

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow={fanpact ? "FanPact admin" : "School admin"}
      title={fanpact ? "Change log" : "School changes"}
      intro={
        fanpact
          ? "Moves of a family's designation, and every change to a child's school, grade and where the child's 20% goes."
          : "How many children moved into and out of your school. Counts only."
      }
    >
      <Link to="/center-grove/account" className="text-sm font-semibold underline">
        ← My account
      </Link>
      {log.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {log.isError ? (
        <CGNotice tone="error">
          We couldn't load the change log. Please refresh to try again.
        </CGNotice>
      ) : null}
      {data && !data.ok ? (
        <CGNotice tone="error">This page is for program admins only.</CGNotice>
      ) : null}

      {data?.ok ? (
        <CGCard title="Children changing school">
          <p className="mb-3 text-sm text-muted-foreground">
            Children who moved from one school to another. A child's first school is not counted;
            demo accounts are left out.
          </p>
          <table className="w-full text-sm" data-testid="cg-school-moves">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="py-2 font-semibold">School</th>
                <th className="py-2 text-right font-semibold">Moved in</th>
                <th className="py-2 text-right font-semibold">Moved out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.moves.map((m) => (
                <tr key={m.schoolSlug}>
                  <td className="py-2">{getCGSchool(m.schoolSlug)?.name ?? m.schoolSlug}</td>
                  <td className="py-2 text-right font-semibold">{m.movedIn}</td>
                  <td className="py-2 text-right font-semibold">{m.movedOut}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CGCard>
      ) : null}

      {data?.ok && data.role === "fanpact_admin" ? (
        <CGCard title="History">
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
            {CG_CHANGE_LOG_FILTERS.map((option) => (
              <Button
                key={option.value}
                type="button"
                size="sm"
                variant={filter === option.value ? "default" : "outline"}
                aria-pressed={filter === option.value}
                onClick={() =>
                  void navigate({
                    to: ".",
                    search: option.value === "all" ? {} : { show: option.value },
                    replace: true,
                  })
                }
              >
                {option.label}
              </Button>
            ))}
          </div>
          <form
            className="mb-4 flex flex-wrap items-end gap-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              setSearch(typed.trim());
            }}
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="cg-change-search">Child's name or guardian's email</Label>
              <Input
                id="cg-change-search"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                maxLength={120}
                autoComplete="off"
              />
            </div>
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>

          {filter !== "children" ? (
            <section className="mb-6" aria-labelledby="cg-family-log-title">
              <h3 id="cg-family-log-title" className="mb-2 text-sm font-semibold">
                Families: designation moves
              </h3>
              {data.families.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {search
                    ? "No designation moves found for that search."
                    : "No designation moves yet."}
                </p>
              ) : (
                <ul className="space-y-5" data-testid="cg-family-log">
                  {data.families.map((family) => (
                    <li key={family.userId} className="rounded-xl border border-border p-4">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="min-w-0 truncate text-base font-semibold">
                          {family.email}
                        </span>
                        {family.isDemo ? (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                            Demo
                          </span>
                        ) : null}
                      </div>
                      <ol className="mt-3 divide-y divide-border text-sm">
                        {family.entries.map((entry, i) => (
                          <li
                            key={i}
                            className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3"
                          >
                            <span className="min-w-0">
                              <span className="font-semibold">{entry.what}:</span> {entry.from} →{" "}
                              {entry.to}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {entry.source} · {when(entry.changedAt)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {filter !== "families" ? (
            <section aria-labelledby="cg-child-log-title">
              <h3 id="cg-child-log-title" className="mb-2 text-sm font-semibold">
                Children: school, grade and 20%
              </h3>
              {data.children.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {search ? "No changes found for that search." : "No changes yet."}
                </p>
              ) : (
                <ul className="space-y-5" data-testid="cg-change-log">
                  {data.children.map((child) => (
                    <li key={child.childId} className="rounded-xl border border-border p-4">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-base font-semibold">{child.name}</span>
                        <span className="min-w-0 truncate text-xs text-muted-foreground">
                          {child.guardianEmail}
                        </span>
                        {child.isDemo ? (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                            Demo
                          </span>
                        ) : null}
                      </div>
                      <ol className="mt-3 divide-y divide-border text-sm">
                        {child.entries.map((entry, i) => (
                          <li
                            key={i}
                            className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3"
                          >
                            <span className="min-w-0">
                              <span className="font-semibold">{entry.what}:</span> {entry.from} →{" "}
                              {entry.to}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {entry.source} · {when(entry.changedAt)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </li>
                  ))}
                </ul>
              )}
              {!search && data.children.length > 0 ? (
                <p className="mt-4 text-xs text-muted-foreground">
                  Showing the most recent changes. Search to see one child's full history.
                </p>
              ) : null}
            </section>
          ) : null}
        </CGCard>
      ) : null}
    </CGPageShell>
  );
}
