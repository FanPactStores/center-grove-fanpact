import { Link, createFileRoute } from "@tanstack/react-router";
import { CGLeaguesOff, CGLeaguesSection } from "@/components/fanpact/CGSchoolUI";
import { useCGSettings } from "@/lib/cg-settings";

export const Route = createFileRoute("/center-grove/summer-youth-leagues")({
  head: () => ({
    meta: [
      { title: "Summer Youth Leagues — Center Grove × FanPact" },
      { name: "description", content: "Center Grove's summer youth leagues. Pick a league or team and your everyday purchases support it." },
      { property: "og:title", content: "Summer Youth Leagues — Center Grove × FanPact" },
      { property: "og:description", content: "Choose a Center Grove summer youth league or team to support with every purchase." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SummerYouthLeagues,
});

function SummerYouthLeagues() {
  const { show } = useCGSettings();
  if (!show.page) return <CGLeaguesOff />;
  return (
    <main className="bg-background">
      <section style={{ background: "var(--brand)", color: "var(--brand-foreground)" }}>
        <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
          <Link to="/center-grove" className="text-xs uppercase tracking-[0.2em] opacity-80 hover:opacity-100">
            ← Center Grove
          </Link>
          <h1 className="mt-3 font-display text-5xl tracking-tight md:text-6xl">Summer Youth Leagues</h1>
        </div>
      </section>
      <CGLeaguesSection />
    </main>
  );
}
