import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { supabase } from "@/integrations/supabase/client";
import { useCGSession } from "@/lib/cg-auth";
import {
  CG_EMAIL_CONFIRMATION_URL,
  hasCGConfirmationLinkError,
  isCGEmailNotConfirmedError,
} from "@/lib/cg-email-confirmation";
import { parseClaimCode } from "@/lib/cg-claim";
import { parseInviteToken } from "@/lib/cg-guardians";

type SignInSearch = {
  confirmation?: "invalid";
  next?: "pantry-drive";
  adults?: number;
  children?: number;
  /** A family code or guardian invite to go back to once signed in. */
  claim?: string;
  invite?: string;
};

const count = (raw: unknown, min: number) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= 12 ? n : undefined;
};

export const Route = createFileRoute("/center-grove/sign-in")({
  validateSearch: (search: Record<string, unknown>): SignInSearch => {
    const adults = count(search["adults"], 1);
    const children = count(search["children"], 0);
    const claim = parseClaimCode(search["claim"]);
    const invite = parseInviteToken(search["invite"]);
    return {
      ...(claim ? { claim } : {}),
      ...(invite ? { invite } : {}),
      ...(search["confirmation"] === "invalid" || hasCGConfirmationLinkError(search) ? { confirmation: "invalid" as const } : {}),
      // "Build my list" on the home page: sign in, then land on the household step with the numbers.
      ...(search["next"] === "pantry-drive" ? { next: "pantry-drive" as const } : {}),
      ...(adults !== undefined ? { adults } : {}),
      ...(children !== undefined ? { children } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Sign in — Center Grove × FanPact" },
      { name: "description", content: "Sign in to your Center Grove guardian account to manage your children and Pantry Drive designation." },
      { property: "og:title", content: "Sign in — Center Grove × FanPact" },
      { property: "og:description", content: "Sign in to your Center Grove guardian account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SignInPage,
});

function SignInPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { ready, session } = useCGSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  const { next, adults, children, claim, invite } = search;
  const goOn = () => {
    // Came from a guardian invite or a family code link: back to it, still carrying it.
    if (invite) return navigate({ to: "/center-grove/guardian-invite/$token", params: { token: invite }, replace: true });
    if (claim) return navigate({ to: "/center-grove/claim/$code", params: { code: claim }, replace: true });
    if (next === "pantry-drive") {
      return navigate({
        to: "/center-grove/pantry-drive",
        search: { ...(adults !== undefined ? { adults } : {}), ...(children !== undefined ? { children } : {}) },
        replace: true,
      });
    }
    return navigate({ to: "/center-grove/account", replace: true });
  };

  // Already signed in: go straight on (the dashboard, or the list that sent them here).
  useEffect(() => {
    if (ready && session) void goOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, session, next, adults, children, claim, invite]);

  // Auth errors in a hash are client-only; replace them with a readable sign-in state.
  useEffect(() => {
    if (hasCGConfirmationLinkError({}, window.location.hash)) {
      void navigate({
        to: "/center-grove/sign-in",
        search: { confirmation: "invalid" },
        hash: "",
        replace: true,
      });
    }
  }, [navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationRequired(false);
    setResent(false);
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (signInError) {
      if (isCGEmailNotConfirmedError(signInError)) {
        setConfirmationRequired(true);
      } else {
        setError("That email and password don't match. Please try again.");
      }
      return;
    }
    void goOn();
  };

  const resendConfirmation = async () => {
    setError(null);
    setResent(false);
    const address = email.trim();
    if (!address) {
      setError("Enter your email above, then resend the confirmation email.");
      return;
    }
    setResending(true);
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email: address,
      options: { emailRedirectTo: CG_EMAIL_CONFIRMATION_URL },
    });
    setResending(false);
    if (resendError) {
      setError(resendError.message);
      return;
    }
    setResent(true);
  };

  const showConfirmation = confirmationRequired || search.confirmation === "invalid";

  return (
    <CGPageShell
      eyebrow="Center Grove account"
      title="Sign in"
      intro="Accounts are only needed for the Pantry Drive. Everyday shopping stays open to everyone."
    >
      <CGCard>
        <form onSubmit={submit} className="space-y-4">
          {error ? <CGNotice tone="error">{error}</CGNotice> : null}
          {showConfirmation ? (
            <CGNotice>
              <div className="space-y-3">
                <p>
                  {search.confirmation === "invalid" && !confirmationRequired
                    ? "That confirmation link has expired or was already used. Enter your email below to request a new one."
                    : "Check your inbox to confirm your email"}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resendConfirmation}
                  disabled={resending}
                >
                  {resending ? "Sending…" : "Resend confirmation email"}
                </Button>
              </div>
            </CGNotice>
          ) : null}
          {resent ? (
            <CGNotice tone="success">Confirmation email sent. Check your inbox.</CGNotice>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="cg-signin-email">Email</Label>
            <Input
              id="cg-signin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setConfirmationRequired(false);
                setResent(false);
              }}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cg-signin-password">Password</Label>
            <Input
              id="cg-signin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={busy} className="w-full" style={cgButtonStyle}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <p className="mt-4 text-sm text-muted-foreground">
          New here?{" "}
          <Link
            to="/center-grove/register"
            search={{
              ...(adults !== undefined ? { adults } : {}),
              ...(children !== undefined ? { children } : {}),
              ...(claim ? { claim } : {}),
              ...(invite ? { invite } : {}),
            }}
            className="font-semibold text-foreground underline"
          >
            Create an account
          </Link>
        </p>
      </CGCard>
    </CGPageShell>
  );
}
