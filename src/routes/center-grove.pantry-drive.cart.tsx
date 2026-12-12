import { Link, createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CGCard, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { CGDriveCart } from "@/components/fanpact/CGDriveCart";
import { useCGSession } from "@/lib/cg-auth";
import { CG_CHECKOUT_SIGN_IN_MESSAGE } from "@/lib/cg-checkout";

export const Route = createFileRoute("/center-grove/pantry-drive/cart")({
  head: () => ({
    meta: [
      { title: "Pantry Drive cart — Center Grove × FanPact" },
      { name: "description", content: "Your family's Pantry Drive order, kept apart from your everyday cart." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Pantry Drive cart — Center Grove × FanPact" },
      { property: "og:description", content: "Your family’s separate Pantry Drive order and secure Stripe test checkout." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PantryDriveCartPage,
});

function PantryDriveCartPage() {
  const { ready, session } = useCGSession();
  return (
    <CGPageShell width="max-w-3xl" eyebrow="Quarterly Program Pantry Drive" title="Pantry Drive order - pickup around February 15">
      {!ready ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !session ? (
        <CGCard title="Sign in to continue">
          <p className="text-sm text-muted-foreground" data-testid="cg-checkout-sign-in-note">{CG_CHECKOUT_SIGN_IN_MESSAGE}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild style={cgButtonStyle}>
              <Link to="/center-grove/sign-in" search={{ next: "drive-cart" }}>Sign in</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/center-grove/register" search={{ next: "drive-cart" }}>Create account</Link>
            </Button>
          </div>
        </CGCard>
      ) : (
        <CGDriveCart key={session.user.id} userId={session.user.id} />
      )}
    </CGPageShell>
  );
}
