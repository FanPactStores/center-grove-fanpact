import { Link, createFileRoute, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CGAddChild } from "@/components/fanpact/CGAddChild";
import {
  CGAccountProblem,
  CGCard,
  CGNotice,
  CGPageShell,
  cgButtonStyle,
} from "@/components/fanpact/CGAccountUI";
import { CGDesignationForm } from "@/components/fanpact/CGDesignationForm";
import { cgSaveDesignation } from "@/lib/cg-account.functions";
import { cgCatalogQuery, cgMeQuery } from "@/lib/cg-account-queries";
import { useCGSession } from "@/lib/cg-auth";
import { parseHouseholdHint } from "@/lib/cg-drive-list";

export const Route = createFileRoute("/center-grove/_authed/welcome")({
  head: () => ({
    meta: [
      { title: "Welcome — Center Grove × FanPact" },
      { name: "description", content: "Finish setting up your Center Grove guardian account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(cgCatalogQuery),
      context.queryClient.ensureQueryData(cgMeQuery),
    ]);
  },
  errorComponent: WelcomeError,
  notFoundComponent: WelcomeNotFound,
  component: WelcomePage,
});

function WelcomeError({ error }: ErrorComponentProps) {
  return (
    <CGAccountProblem
      message={error instanceof Error && error.message ? error.message : "Please try again."}
    />
  );
}

function WelcomeNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

function WelcomePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: catalog } = useSuspenseQuery(cgCatalogQuery);
  const { data: me } = useSuspenseQuery(cgMeQuery);
  const saveDesignation = useServerFn(cgSaveDesignation);
  const [step, setStep] = useState<"supporting" | "children">("supporting");
  const [added, setAdded] = useState(0);

  // "My child" was chosen before any child existed: point the designation at the first one added.
  const designateChild = useMutation({
    mutationFn: (childId: string) => saveDesignation({ data: { type: "child", targetId: childId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["cg", "me"] }),
  });

  // Came from "Build my list": finish on the list's household step with the same numbers.
  const { session } = useCGSession();
  const householdHint = parseHouseholdHint(session?.user.user_metadata["cg_household"]);
  const toDashboard = () =>
    void (householdHint
      ? navigate({ to: "/center-grove/pantry-drive", search: householdHint })
      : navigate({ to: "/center-grove/account" }));

  if (step === "supporting") {
    return (
      <CGPageShell
        eyebrow="Step 2 of 3"
        title="Who are you supporting?"
        intro={`Welcome${me.firstName ? `, ${me.firstName}` : ""}. Choose where your Pantry Drive contributions go. You can change this any time.`}
      >
        <CGCard>
          <CGDesignationForm
            catalog={catalog}
            children={me.children}
            current={me.designation}
            submitLabel="Continue"
            onSaved={(type) => (type === "child" ? setStep("children") : toDashboard())}
            onChooseNewChild={() => setStep("children")}
          />
        </CGCard>
      </CGPageShell>
    );
  }

  return (
    <CGPageShell
      eyebrow="Step 3 of 3"
      title="Add your child(ren)"
      intro="Type your child's name exactly as their program has it. We'll check it against the program's list."
    >
      <CGCard>
        <CGAddChild
          catalog={catalog}
          onChildSaved={(child) => {
            setAdded((n) => n + 1);
            if (me.designation?.type !== "child" && child.status !== "rejected") {
              designateChild.mutate(child.id);
            }
          }}
        />
      </CGCard>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={toDashboard} style={cgButtonStyle}>
          {householdHint ? "Continue to my list" : added > 0 ? "Go to my dashboard" : "Skip for now"}
        </Button>
        <p className="text-xs text-muted-foreground">
          You can add another child from your dashboard at any time.
        </p>
      </div>
    </CGPageShell>
  );
}
