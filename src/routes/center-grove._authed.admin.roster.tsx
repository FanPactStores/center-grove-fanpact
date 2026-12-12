import { Link, createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { cgSelectClass } from "@/components/fanpact/CGChildSchoolForm";
import { catalogSchools, cgCatalogQuery, cgMyAdminRoleQuery } from "@/lib/cg-account-queries";
import { tidyName } from "@/lib/cg-account-shared";
import { cgAddRosterEntry } from "@/lib/cg-claim.functions";

export const Route = createFileRoute("/center-grove/_authed/admin/roster")({
  head: () => ({
    meta: [
      { title: "Private roster — Center Grove × FanPact" },
      { name: "description", content: "Add a family who emailed in to the private roster." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server function checks the admin role again itself.
  beforeLoad: async ({ context }) => {
    const isAdmin = await context.queryClient.fetchQuery(cgMyAdminRoleQuery(context.userId));
    if (!isAdmin) throw redirect({ to: "/center-grove/account" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(cgCatalogQuery),
  errorComponent: RosterError,
  notFoundComponent: RosterNotFound,
  component: RosterPage,
});

function RosterError({ error }: ErrorComponentProps) {
  return <CGAccountProblem message={error instanceof Error && error.message ? error.message : "Please try again."} />;
}

function RosterNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

function RosterPage() {
  const { data: catalog } = useSuspenseQuery(cgCatalogQuery);
  const add = useServerFn(cgAddRosterEntry);
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [schoolSlug, setSchoolSlug] = useState("");
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { guardianEmail: string; firstName: string; lastName: string; schoolSlug: string }) => add({ data: input }),
    onMutate: () => setNote(null),
    onError: () => setNote({ tone: "error", text: "Check the email address and names, then try again." }),
    onSuccess: (result, input) => {
      if (!result.ok) {
        return setNote({
          tone: "error",
          text: result.reason === "school" ? "Choose one of the schools." : "This page is for FanPact admins only.",
        });
      }
      setNote({
        tone: "success",
        text: result.added
          ? `Added. When ${input.guardianEmail} adds ${input.firstName} ${input.lastName} with "I don't have a code", the child is verified.`
          : "That family and child were already on the private roster.",
      });
      setFirstName("");
      setLastName("");
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { guardianEmail: email.trim(), firstName: tidyName(firstName), lastName: tidyName(lastName), schoolSlug };
    if (!input.guardianEmail || !input.firstName || !input.lastName) return setNote({ tone: "error", text: "Fill in the email and both names." });
    if (!schoolSlug) return setNote({ tone: "error", text: "Choose the child's school." });
    mutation.mutate(input);
  };

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="FanPact admin"
      title="Add to private roster"
      intro="For a family without a code who emailed info@fanpact.net. The roster is never shown; this page only adds to it."
    >
      <CGCard>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {note ? <CGNotice tone={note.tone}>{note.text}</CGNotice> : null}
          <div className="space-y-1.5">
            <Label htmlFor="cg-roster-email">Guardian's email</Label>
            <Input id="cg-roster-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="off" />
            <p className="text-xs text-muted-foreground">Must be the email the guardian signs in with.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cg-roster-first">Child's first name</Label>
              <Input id="cg-roster-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={60} autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cg-roster-last">Child's last name</Label>
              <Input id="cg-roster-last" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={60} autoComplete="off" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cg-roster-school">School</Label>
            <select id="cg-roster-school" value={schoolSlug} onChange={(e) => setSchoolSlug(e.target.value)} className={cgSelectClass}>
              <option value="">Choose a school</option>
              {catalogSchools(catalog).map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={mutation.isPending} style={cgButtonStyle}>
            {mutation.isPending ? "Adding…" : "Add to private roster"}
          </Button>
        </form>
      </CGCard>
      <Link to="/center-grove/account" className="text-sm font-semibold underline">
        Back to my account
      </Link>
    </CGPageShell>
  );
}
