import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { supabase } from "@/integrations/supabase/client";
import { useCGSession } from "@/lib/cg-auth";

export const Route = createFileRoute("/center-grove/sign-in")({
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
  const { ready, session } = useCGSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in: go straight to the dashboard.
  useEffect(() => {
    if (ready && session) void navigate({ to: "/center-grove/account", replace: true });
  }, [ready, session, navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (signInError) {
      setError(
        /confirm/i.test(signInError.message)
          ? "Please confirm your email first — open the link we sent when you registered."
          : "That email and password don't match. Please try again.",
      );
      return;
    }
    void navigate({ to: "/center-grove/account", replace: true });
  };

  return (
    <CGPageShell
      eyebrow="Center Grove account"
      title="Sign in"
      intro="Accounts are only needed for the Pantry Drive. Everyday shopping stays open to everyone."
    >
      <CGCard>
        <form onSubmit={submit} className="space-y-4">
          {error ? <CGNotice tone="error">{error}</CGNotice> : null}
          <div className="space-y-1.5">
            <Label htmlFor="cg-signin-email">Email</Label>
            <Input
              id="cg-signin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
          <Link to="/center-grove/register" className="font-semibold text-foreground underline">
            Create an account
          </Link>
        </p>
      </CGCard>
    </CGPageShell>
  );
}
