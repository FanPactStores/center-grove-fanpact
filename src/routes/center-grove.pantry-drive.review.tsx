import { Link, createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CGCard, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { CGDriveReview } from "@/components/fanpact/CGDriveReview";
import { useCGSession } from "@/lib/cg-auth";

export const Route = createFileRoute("/center-grove/pantry-drive/review")({
  head: () => ({
    meta: [
      { title: "Review your Pantry Drive list — Center Grove × FanPact" },
      { name: "description", content: "Review your family's Pantry Drive list before you order." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PantryDriveReviewPage,
});

function PantryDriveReviewPage() {
  const { ready, session } = useCGSession();
  return (
    <CGPageShell width="max-w-3xl" eyebrow="Quarterly Program Pantry Drive" title="Review my list">
      {!ready ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !session ? (
        <CGCard title="Sign in to continue">
          <p className="text-sm text-muted-foreground">Sign in to see your family's Pantry Drive list and order.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild style={cgButtonStyle}>
              <Link to="/center-grove/sign-in">Sign in</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/center-grove/register">Create account</Link>
            </Button>
          </div>
        </CGCard>
      ) : (
        <CGDriveReview key={session.user.id} userId={session.user.id} />
      )}
    </CGPageShell>
  );
}
