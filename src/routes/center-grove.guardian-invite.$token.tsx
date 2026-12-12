import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useCGSession } from "@/lib/cg-auth";
import { clearGuardianInvite, rememberGuardianInvite } from "@/lib/cg-claim-store";
import { parseInviteToken, type CGInviteProblem } from "@/lib/cg-guardians";
import { cgAcceptGuardianInvite, cgPreviewGuardianInvite } from "@/lib/cg-guardians.functions";
import { cgChildDesignation } from "@/lib/cg-designation";
import { announceCGThanks, markBrowserChosen } from "@/lib/cg-thanks-store";
import { setDesignation } from "@/lib/designation";

/** A guardian invite link: /center-grove/guardian-invite/[TOKEN]. Sign-in or registration comes first and keeps it. */
export const Route = createFileRoute("/center-grove/guardian-invite/$token")({
  head: () => ({
    meta: [
      { title: "Guardian invite — Center Grove × FanPact" },
      { name: "description", content: "Accept an invitation to be added as a guardian on a Center Grove family account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Guardian invite — Center Grove × FanPact" },
      { property: "og:description", content: "Accept an invitation to be added as a guardian." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuardianInvitePage,
});

const PROBLEM: Record<CGInviteProblem, string> = {
  invalid: "This invite isn't active. Ask the guardian who invited you for a new link.",
  expired: "This invite has expired. Ask the guardian who invited you for a new link.",
  used: "This invite was already used. Ask the guardian who invited you for a new link.",
  full: "This student already has the most guardians an account can hold.",
  unconfirmed: "Please confirm your email address first, then open this link again.",
};

function GuardianInvitePage() {
  const params = Route.useParams();
  const token = parseInviteToken(params.token);
  const { ready, session } = useCGSession();
  const queryClient = useQueryClient();
  const preview = useServerFn(cgPreviewGuardianInvite);
  const accept = useServerFn(cgAcceptGuardianInvite);
  const [joined, setJoined] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (token) rememberGuardianInvite(token);
  }, [token]);

  const lookup = useQuery({
    queryKey: ["cg", "guardian-invite", token, session?.user.id],
    queryFn: () => preview({ data: { token: token ?? "" } }),
    enabled: token !== null && session !== null,
    retry: false,
    staleTime: 0,
  });
  const finished = () => {
    clearGuardianInvite();
    void supabase.auth.updateUser({ data: { cg_guardian_invite: null } });
    void queryClient.invalidateQueries({ queryKey: ["cg"] });
  };
  const join = useMutation({
    mutationFn: () => accept({ data: { token: token ?? "" } }),
    onMutate: () => setProblem(null),
    onError: () => setProblem("We couldn't add you just now. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) return setProblem(PROBLEM[result.reason]);
      finished();
      setJoined(true);
      // A guardian who had not chosen yet now supports the invited child: say thank you.
      if (result.designated && lookup.data?.ok) {
        const designation = cgChildDesignation({ id: result.childId, firstName: lookup.data.firstName });
        setDesignation("center-grove", designation);
        markBrowserChosen();
        announceCGThanks({ kind: "panel", designation });
      }
    },
  });
  const invite = lookup.data;
  const already = invite?.ok === true && invite.already;
  useEffect(() => {
    if (already) finished();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [already]);

  const carried = token ? { invite: token } : {};

  return (
    <CGPageShell
      eyebrow="Center Grove"
      title={invite?.ok ? `Join as ${invite.firstName}'s guardian` : "Guardian invite"}
      intro="A second guardian can see the student, designate the student and share the student's family link."
    >
      <CGCard>
        {!token ? <CGNotice tone="error">{PROBLEM.invalid}</CGNotice> : null}
        {token && !ready ? <p className="text-sm text-muted-foreground">One moment…</p> : null}

        {token && ready && !session ? (
          <div className="space-y-4" data-testid="cg-invite-signed-out">
            <p className="text-sm text-muted-foreground">
              Sign in or create an account first. We'll keep your invite and bring you straight back.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild style={cgButtonStyle}>
                <Link to="/center-grove/register" search={carried}>
                  Create an account
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/center-grove/sign-in" search={carried}>
                  Sign in
                </Link>
              </Button>
            </div>
          </div>
        ) : null}

        {session && lookup.isPending && token ? <p className="text-sm text-muted-foreground">Opening the invite…</p> : null}
        {lookup.isError ? <CGNotice tone="error">We couldn't open this invite just now. Please try again.</CGNotice> : null}
        {invite && !invite.ok ? <CGNotice tone="error">{PROBLEM[invite.reason]}</CGNotice> : null}
        {problem ? <CGNotice tone="error">{problem}</CGNotice> : null}

        {invite?.ok ? (
          <div className="space-y-4" data-testid="cg-invite">
            {joined || invite.already ? (
              <CGNotice tone="success">
                You are a guardian of {invite.childLabel}. {invite.firstName} is now on your dashboard.
              </CGNotice>
            ) : (
              <>
                <p className="text-sm">
                  You've been invited to be added as a guardian of{" "}
                  <span className="font-semibold">{invite.childLabel}</span>.
                </p>
                <p className="text-sm text-muted-foreground">
                  Payouts for {invite.firstName} stay with the guardian who linked {invite.firstName}, unless that
                  guardian hands the role to you.
                </p>
                <Button disabled={join.isPending} style={cgButtonStyle} onClick={() => join.mutate()}>
                  {join.isPending ? "Adding…" : `Yes, add me as ${invite.firstName}'s guardian`}
                </Button>
              </>
            )}
          </div>
        ) : null}
      </CGCard>
      {session ? (
        <Link to="/center-grove/account" className="text-sm font-semibold underline">
          Go to my account
        </Link>
      ) : null}
    </CGPageShell>
  );
}
