import { Link, createFileRoute } from "@tanstack/react-router";
import { CGCard, CGPageShell } from "@/components/fanpact/CGAccountUI";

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
  return (
    <CGPageShell width="max-w-3xl" eyebrow="Quarterly Program Pantry Drive" title="Review my list">
      <CGCard>
        <p className="text-sm text-muted-foreground">
          Your list is saved. The review and ordering step is coming soon.
        </p>
        <Link to="/center-grove/pantry-drive" className="mt-4 inline-block text-sm font-semibold underline">
          Back to my list
        </Link>
      </CGCard>
    </CGPageShell>
  );
}
