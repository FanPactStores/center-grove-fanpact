import { Link, createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CGCard, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { CGDriveChecklist } from "@/components/fanpact/CGDriveChecklist";
import { CGDriveCounter } from "@/components/fanpact/CGDriveCounter";
import { useCGSession } from "@/lib/cg-auth";
import { parseHouseholdHint } from "@/lib/cg-drive-list";

type DriveSearch = { step?: number; adults?: number; children?: number };

const count = (raw: unknown, min: number) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= 12 ? n : undefined;
};

export const Route = createFileRoute("/center-grove/pantry-drive/")({
  validateSearch: (search: Record<string, unknown>): DriveSearch => {
    const step = Number(search["step"]);
    // adults/children arrive from "Build my list" on the home page and prefill the household step.
    const adults = count(search["adults"], 1);
    const children = count(search["children"], 0);
    return {
      ...(Number.isInteger(step) && step > 0 && step < 50 ? { step } : {}),
      ...(adults !== undefined ? { adults } : {}),
      ...(children !== undefined ? { children } : {}),
    };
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
  // Numbers chosen with "Build my list" before the account existed, kept with the account.
  const signupHint = parseHouseholdHint(session?.user.user_metadata["cg_household"]);

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="Quarterly Program Pantry Drive"
      title="Your Pantry Drive list"
      intro="Stock up on a quarter's worth of everyday essentials. Every item on your list contributes to the program, team or child you support."
    >
      <CGDriveCounter tone="light" />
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
              <Link
                to="/center-grove/sign-in"
                search={{
                  next: "pantry-drive",
                  ...(search.adults !== undefined ? { adults: search.adults } : {}),
                  ...(search.children !== undefined ? { children: search.children } : {}),
                }}
              >
                Sign in
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link
                to="/center-grove/register"
                search={{
                  ...(search.adults !== undefined ? { adults: search.adults } : {}),
                  ...(search.children !== undefined ? { children: search.children } : {}),
                }}
              >
                Create account
              </Link>
            </Button>
          </div>
        </CGCard>
      ) : (
        <CGDriveChecklist
          key={session.user.id}
          userId={session.user.id}
          step={search.step ?? 0}
          {...(search.adults !== undefined || search.children !== undefined
            ? { householdHint: { ...(search.adults !== undefined ? { adults: search.adults } : {}), ...(search.children !== undefined ? { children: search.children } : {}) } }
            : {})}
          {...(signupHint ? { firstTimeHint: signupHint } : {})}
          onStep={(step) => void navigate({ to: ".", search: step > 0 ? { step } : {} })}
        />
      )}
    </CGPageShell>
  );
}
