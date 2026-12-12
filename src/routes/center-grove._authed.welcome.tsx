import { Link, createFileRoute, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { cgChildCanEarn } from "@/lib/cg-account-shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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
import { cgChildDesignation } from "@/lib/cg-designation";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import { CG_DRIVE_PATH } from "@/lib/cg-thanks";
import { cgCatalogQuery, cgMeQuery } from "@/lib/cg-account-queries";
import { useCGSession } from "@/lib/cg-auth";
import { parseHouseholdHint } from "@/lib/cg-drive-list";
import { pendingClaimCode } from "@/lib/cg-claim";
import { readClaimCode, readGuardianInvite } from "@/lib/cg-claim-store";
import { parseInviteToken } from "@/lib/cg-guardians";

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
  const { data: catalog } = useSuspenseQuery(cgCatalogQuery);
  const { data: me } = useSuspenseQuery(cgMeQuery);
  const { set: designate } = useCGDesignation();
  const [added, setAdded] = useState(0);

  // Came from "Build my list": finish on the list's household step with the same numbers.
  const { session } = useCGSession();
  const metadata: Record<string, unknown> = session?.user.user_metadata ?? {};
  // Arrived with a family code (claim link, then sign-in or registration): go straight to adding the child.
  // This page never renders on the server, so the browser's storage can be read here.
  const liveClaim = pendingClaimCode({ stored: readClaimCode(), metadata: metadata["cg_claim_code"] });
  const [claimCode, setClaimCode] = useState(liveClaim);
  const [step, setStep] = useState<"supporting" | "children">(liveClaim ? "children" : "supporting");
  // The account's copy of the code can arrive a moment after the page (a different browser opened the email).
  useEffect(() => {
    if (liveClaim && !claimCode && added === 0) {
      setClaimCode(liveClaim);
      setStep("children");
    }
  }, [liveClaim, claimCode, added]);
  // Arrived with a guardian invite: finish it first.
  const invite = readGuardianInvite() ?? parseInviteToken(metadata["cg_guardian_invite"]);
  useEffect(() => {
    if (invite) void navigate({ to: "/center-grove/guardian-invite/$token", params: { token: invite }, replace: true });
  }, [invite, navigate]);
  const householdHint = parseHouseholdHint(session?.user.user_metadata["cg_household"]);
  const toDashboard = () =>
    void (householdHint
      ? navigate({ to: "/center-grove/pantry-drive", search: householdHint })
      : navigate({ to: "/center-grove/account" }));
  // Registration ends with the thank-you panel; its "Start shopping" leads to the list they were building.
  const returnTo = householdHint
    ? `${CG_DRIVE_PATH}?${new URLSearchParams(
        Object.entries(householdHint).map(([key, value]) => [key, String(value)]),
      ).toString()}`
    : undefined;
  const thanks = { celebrate: true, ...(returnTo ? { returnTo } : {}) };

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
            celebrate
            {...(returnTo ? { returnTo } : {})}
            onSaved={(type) => (type === "child" ? setStep("children") : toDashboard())}
            onChooseNewChild={() => setStep("children")}
          />
        </CGCard>
      </CGPageShell>
    );
  }

  return (
    <CGPageShell
      eyebrow={claimCode ? "Link your student" : "Step 3 of 3"}
      title="Add your child(ren)"
      intro="Enter the family code from your school's letter, with your child's name and grade. Each child has their own code."
    >
      <CGCard>
        <CGAddChild
          catalog={catalog}
          {...(claimCode ? { initialCode: claimCode } : {})}
          onChildSaved={(child) => {
            setAdded((n) => n + 1);
            if (me.designation?.type !== "child" && cgChildCanEarn(child)) {
              // "My child" was chosen before any child existed: the first one added becomes the designation.
              void designate(cgChildDesignation(child), thanks);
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
