import { Link, createFileRoute } from "@tanstack/react-router";
import { CGSchoolCards } from "@/components/fanpact/CGSchoolUI";
import { CG_SCHOOLS } from "@/data/center-grove-schools";

export const Route = createFileRoute("/center-grove/schools/")({
  head: () => ({
    meta: [
      { title: "Schools — Center Grove × FanPact" },
      { name: "description", content: "The 9 Center Grove schools. Pick a school, then the activity you want your everyday purchases to support." },
      { property: "og:title", content: "Schools — Center Grove × FanPact" },
      { property: "og:description", content: "Choose a Center Grove school or school activity to support with every purchase." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SchoolsIndex,
});

function SchoolsIndex() {
  return (
    <main className="bg-background">
      <section style={{ background: "var(--brand)", color: "var(--brand-foreground)" }}>
        <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
          <Link to="/center-grove" className="text-xs uppercase tracking-[0.2em] opacity-80 hover:opacity-100">
            ← Center Grove
          </Link>
          <h1 className="mt-3 font-display text-5xl tracking-tight md:text-6xl">Choose a school</h1>
          <p className="mt-4 max-w-xl opacity-85">
            {CG_SCHOOLS.length} Center Grove schools. Pick one, then drill into the activity you want your
            contributions to support.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        <CGSchoolCards withLeagues />
      </section>
    </main>
  );
}
