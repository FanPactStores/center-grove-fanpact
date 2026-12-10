import { Link, createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CGCard, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { CGDriveChecklist } from "@/components/fanpact/CGDriveChecklist";
import { useCGSession } from "@/lib/cg-auth";

type DriveSearch = { step?: number };

export const Route = createFileRoute("/center-grove/pantry-drive/")({
  validateSearch: (search: Record<string, unknown>): DriveSearch => {
    const step = Number(search["step"]);
    return Number.isInteger(step) && step > 0 && step < 50 ? { step } : {};
  },
  head: () => ({
    meta: [
      { title: "Quarterly Program Pantry Drive — Center Grove × FanPact" },
      {
        name: "description",
        content:
          "Build your family's quarterly Pantry Drive list of everyday essentials. Every item contributes to your Center Grove program.",
      },
      { property: "og:title", content: "Quarterly Program Pantry Drive — Center Grove × FanPact" },
      {
        property: "og:description",
        content: "Stock up on everyday essentials once a quarter and support your Center Grove program.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PantryDrivePage,
});

function PantryDrivePage() {
  const { ready, session } = useCGSession();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Quarterly Program Pantry Drive"
      title="Your Pantry Drive list"
      intro="Stock up on a quarter's worth of everyday essentials. Every item on your list contributes to the program, team or child you support."
    >
      {!ready ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !session ? (
        <CGCard title="Sign in to build your list">
          <p className="text-sm text-muted-foreground">
            The Pantry Drive is for Center Grove families. Sign in so we can save your list, suggest quantities for
            your household, and send every contribution to the program, team or child you choose.
          </p>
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
        <CGDriveChecklist
          key={session.user.id}
          userId={session.user.id}
          step={search.step ?? 0}
          onStep={(step) => void navigate({ to: ".", search: step > 0 ? { step } : {} })}
        />
      )}
    </CGPageShell>
  );
}
