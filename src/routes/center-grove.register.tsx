import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { supabase } from "@/integrations/supabase/client";
import { useCGSession } from "@/lib/cg-auth";
import { tidyName } from "@/lib/cg-account-shared";
import { parseHouseholdHint } from "@/lib/cg-drive-list";
import { CG_EMAIL_CONFIRMATION_URL } from "@/lib/cg-email-confirmation";
import { parseClaimCode } from "@/lib/cg-claim";
import { parseInviteToken } from "@/lib/cg-guardians";
import { CG_CHECKOUT_SIGN_IN_MESSAGE, parseCheckoutCart, type CGCheckoutCart } from "@/lib/cg-checkout";
import { rememberCheckoutCart } from "@/lib/cg-claim-store";

type RegisterSearch = { adults?: number; children?: number; claim?: string; invite?: string; next?: CGCheckoutCart };

export const Route = createFileRoute("/center-grove/register")({
  // adults/children arrive from "Build my list"; they are kept with the new account.
  // A family code or guardian invite is kept too, so it survives the confirmation email.
  validateSearch: (search: Record<string, unknown>): RegisterSearch => {
    const claim = parseClaimCode(search["claim"]);
    const invite = parseInviteToken(search["invite"]);
    // A cart the visitor was checking out: registration ends back there.
    const next = parseCheckoutCart(search["next"]);
    return { ...(parseHouseholdHint(search) ?? {}), ...(claim ? { claim } : {}), ...(invite ? { invite } : {}), ...(next ? { next } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Create an account — Center Grove × FanPact" },
      { name: "description", content: "Create a Center Grove guardian account to link your children and choose who your Pantry Drive contributions support." },
      { property: "og:title", content: "Create an account — Center Grove × FanPact" },
      { property: "og:description", content: "Create a Center Grove guardian account for the Pantry Drive." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegisterPage,
});

function RegisterPage() {
  const navigate = useNavigate();
  const { ready, session } = useCGSession();
  const { claim, invite, next, ...hint } = Route.useSearch();
  const hasHint = hint.adults !== undefined || hint.children !== undefined;
  const carried = { ...(claim ? { claim } : {}), ...(invite ? { invite } : {}) };
  // Back to the list that sent them here, with the same numbers.
  const signInSearch = { ...(hasHint ? { next: "pantry-drive" as const, ...hint } : {}), ...(next ? { next } : {}), ...carried };
  const welcomeSearch = next ? { next } : {};
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  // Signed in (for example, back from the confirmation email): continue registration.
  useEffect(() => {
    if (ready && session) void navigate({ to: "/center-grove/welcome", search: next ? { next } : {}, replace: true });
  }, [ready, session, navigate, next]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const first = tidyName(firstName);
    const last = tidyName(lastName);
    const address = email.trim();
    if (!first || !last) return setError("Enter your first and last name.");
    if (password.length < 8) return setError("Choose a password with at least 8 characters.");
    setBusy(true);
    // Kept in this browser too, so the cart is still the destination after the confirmation email.
    if (next) rememberCheckoutCart(next);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: address,
      password,
      options: {
        emailRedirectTo: CG_EMAIL_CONFIRMATION_URL,
        data: {
          first_name: first,
          last_name: last,
          ...(hasHint ? { cg_household: hint } : {}),
          ...(claim ? { cg_claim_code: claim } : {}),
          ...(invite ? { cg_guardian_invite: invite } : {}),
          ...(next ? { cg_next: next } : {}),
        },
      },
    });
    setBusy(false);
    if (signUpError) {
      setError(
        /already/i.test(signUpError.message)
          ? "An account with this email already exists. Sign in instead."
          : signUpError.message,
      );
      return;
    }
    // An existing address comes back with no identities instead of an error.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setError("An account with this email already exists. Sign in instead.");
      return;
    }
    if (data.session) {
      void navigate({ to: "/center-grove/welcome", search: welcomeSearch, replace: true });
      return;
    }
    setSentTo(address);
  };

  return (
    <CGPageShell
      eyebrow="Center Grove account"
      title="Create your account"
      intro={
        <>
          Your account also lets you join our quarterly Pantry Drive, where buying by the case means lower prices and bigger contributions to your student and school.
          <span className="mt-2 block opacity-80">
            {next ? CG_CHECKOUT_SIGN_IN_MESSAGE : "Browsing is open to everyone. You need a free account to check out."}
          </span>
          <span className="mt-2 block opacity-80">
            Family or a friend of a student? After you confirm your email, choose "A student (I'm family or a
            friend)" to find them by name or enter a family code.
          </span>
        </>
      }
    >
      <CGCard>
        {sentTo ? (
          <div className="space-y-3">
            <h2 className="font-display text-2xl tracking-tight">Check your email</h2>
            <p className="text-sm text-muted-foreground">
              We sent a confirmation link to <span className="font-semibold text-foreground">{sentTo}</span>.
              Open it to confirm your address — then we'll ask who you're supporting.
            </p>
            <p className="text-sm text-muted-foreground">
              Already confirmed?{" "}
              <Link to="/center-grove/sign-in" search={signInSearch} className="font-semibold text-foreground underline">
                Sign in
              </Link>
            </p>
          </div>
        ) : (
          <>
            <form onSubmit={submit} className="space-y-4">
              {error ? <CGNotice tone="error">{error}</CGNotice> : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cg-register-first">First name</Label>
                  <Input
                    id="cg-register-first"
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    maxLength={60}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cg-register-last">Last name</Label>
                  <Input
                    id="cg-register-last"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    maxLength={60}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cg-register-email">Email</Label>
                <Input
                  id="cg-register-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Use the email your child's program has on file so we can match you.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cg-register-password">Password</Label>
                <Input
                  id="cg-register-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>
              <Button type="submit" disabled={busy} className="w-full" style={cgButtonStyle}>
                {busy ? "Creating account…" : "Create account"}
              </Button>
            </form>
            <p className="mt-4 text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link to="/center-grove/sign-in" search={signInSearch} className="font-semibold text-foreground underline">
                Sign in
              </Link>
            </p>
          </>
        )}
      </CGCard>
    </CGPageShell>
  );
}
