import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { CGAddChild } from "@/components/fanpact/CGAddChild";
import { CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { Button } from "@/components/ui/button";
import { cgCatalogQuery } from "@/lib/cg-account-queries";
import { useCGSession } from "@/lib/cg-auth";
import { formatClaimCode, parseClaimCode } from "@/lib/cg-claim";
import { rememberClaimCode } from "@/lib/cg-claim-store";

/**
 * A school's family code link: /center-grove/claim/[CODE] (printed as a QR
 * code on the school's letter). Opens "Add your child" with the code filled
 * in; sign-in or registration comes first and keeps the code.
 * Keep this address format stable: printed letters use it.
 */
export const Route = createFileRoute("/center-grove/claim/$code")({
  head: () => ({
    meta: [
      { title: "Link your student — Center Grove × FanPact" },
      { name: "description", content: "Use the family code from your school to link your student to your Center Grove account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Link your student — Center Grove × FanPact" },
      { property: "og:description", content: "Use the family code from your school to link your student." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ClaimPage,
});

function ClaimPage() {
  const params = Route.useParams();
  const navigate = useNavigate();
  const code = parseClaimCode(params.code);
  const { ready, session } = useCGSession();
  const catalog = useQuery({ ...cgCatalogQuery, enabled: session !== null });

  // Kept in this browser so the code is still there after signing in or confirming an email.
  useEffect(() => {
    if (code) rememberClaimCode(code);
  }, [code]);

  const carried = code ? { claim: code } : {};

  return (
    <CGPageShell
      eyebrow="Center Grove"
      title="Link your student"
      intro="Your school's family code links your student to your account, so your contributions reach your student and school."
    >
      <CGCard>
        {code ? (
          <p className="mb-4 text-sm">
            Your family code:{" "}
            <span className="font-mono text-base font-semibold tracking-widest" data-testid="cg-claim-code-shown">
              {formatClaimCode(code)}
            </span>
          </p>
        ) : (
          <div className="mb-4">
            <CGNotice tone="error">
              That link doesn't hold a complete family code. You can type the code from your school's letter instead.
            </CGNotice>
          </div>
        )}

        {!ready ? <p className="text-sm text-muted-foreground">One moment…</p> : null}

        {ready && !session ? (
          <div className="space-y-4" data-testid="cg-claim-signed-out">
            <p className="text-sm text-muted-foreground">
              Sign in or create an account first. We'll keep your code and bring you straight back.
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

        {session && catalog.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {session && catalog.isError ? (
          <CGNotice tone="error">We couldn't load the schools just now. Please reload the page.</CGNotice>
        ) : null}
        {session && catalog.data ? (
          <CGAddChild
            catalog={catalog.data}
            {...(code ? { initialCode: code } : {})}
            onDone={() => void navigate({ to: "/center-grove/account" })}
          />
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
