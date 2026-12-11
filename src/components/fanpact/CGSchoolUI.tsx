import { Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import {
  CG_SCHOOLS,
  CG_SCHOOL_LEVEL_LABEL,
  type CGActivity,
  type CGSchool,
} from "@/data/center-grove-schools";
import { CG_ORGS } from "@/data/center-grove-orgs";
import { useDesignation, type Designation } from "@/lib/designation";

/** Everyday designation for a whole school. */
export function cgSchoolDesignation(school: CGSchool): Designation {
  return { kind: "team", name: school.name, subtitle: "School", code: school.designationCode };
}

/** Everyday designation for one activity of a school. */
export function cgActivityDesignation(school: CGSchool, activity: CGActivity): Designation {
  if (activity.slug === "general") return { ...cgSchoolDesignation(school), code: activity.designationCode };
  return { kind: "team", name: `${school.shortName} · ${activity.name}`, subtitle: school.name, code: activity.designationCode };
}

/** Sets the shopper's everyday designation; shows a tick once this is their choice. */
export function CGDesignateButton({
  designation,
  label,
  size = "lg",
}: {
  designation: Designation;
  label: string;
  size?: "sm" | "lg";
}) {
  const { designation: current, set } = useDesignation("center-grove");
  const active = current.code === designation.code;
  const box = size === "lg" ? "px-5 py-3 text-sm" : "px-3 py-2 text-xs";
  return (
    <button
      type="button"
      onClick={() => set(designation)}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-semibold uppercase tracking-wider shadow-sm ${box}`}
      style={
        active
          ? { background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--border)" }
          : { background: "var(--brand-accent)", color: "var(--gold-foreground)" }
      }
    >
      <Check className="h-4 w-4" />
      {active ? "Designated" : label}
    </button>
  );
}

const cardClass =
  "group relative flex min-h-44 flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-1 hover:shadow-xl";

/** The 9 school cards, optionally followed by a 10th "Summer Youth Leagues" card. */
export function CGSchoolCards({ withLeagues = false }: { withLeagues?: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" data-testid="cg-school-cards">
      {CG_SCHOOLS.map((school) => (
        <Link key={school.slug} to="/center-grove/schools/$school" params={{ school: school.slug }} className={cardClass}>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
              {CG_SCHOOL_LEVEL_LABEL[school.level]}
            </div>
            <div className="mt-2 font-display text-xl leading-tight tracking-tight">{school.name}</div>
          </div>
          <div
            className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--brand-accent)" }}
          >
            {school.activities.length} activities
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </div>
          <div
            className="pointer-events-none absolute -bottom-6 -right-3 font-display text-[8rem] leading-none tracking-tighter opacity-[0.06]"
            style={{ color: "var(--brand-accent)" }}
            aria-hidden
          >
            {school.name[0]}
          </div>
        </Link>
      ))}
      {withLeagues ? (
        <Link
          to="/center-grove/summer-youth-leagues"
          className={cardClass}
          style={{ background: "var(--brand)", color: "var(--brand-foreground)", borderColor: "var(--brand)" }}
        >
          <div>
            <div className="text-[10px] uppercase tracking-widest opacity-70">Community leagues</div>
            <div className="mt-2 font-display text-xl leading-tight tracking-tight">Summer Youth Leagues</div>
          </div>
          <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider">
            {CG_ORGS.length} leagues
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </div>
        </Link>
      ) : null}
    </div>
  );
}

/** "Choose where your contributions go": the organizations section, exactly as it was on the home page. */
export function CGLeaguesSection() {
  const totalPlayers = CG_ORGS.reduce((s, o) => s + o.teams.reduce((ss, t) => ss + t.playerCount, 0), 0);
  return (
    <section id="orgs" className="border-y border-border bg-[var(--surface-2)]">
      <div className="mx-auto max-w-7xl px-4 py-20 lg:px-8">
        <div className="mb-10 text-center">
          <div className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
            {CG_ORGS.length} community organizations · {totalPlayers}+ athletes & members
          </div>
          <h2
            className="mt-3 font-display text-4xl tracking-tight md:text-5xl"
            style={{ color: "var(--brand-accent)" }}
          >
            Choose where your contributions go
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            Pick an organization — then drill into the specific team, age group, or athlete you
            want to support. Your designation is attached to every purchase automatically.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {CG_ORGS.map((org) => (
            <Link
              key={org.slug}
              to="/center-grove/orgs/$org"
              params={{ org: org.slug }}
              className="group relative flex aspect-square flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-1 hover:shadow-xl"
            >
              <div>
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                  {org.category} · {org.season}
                </div>
                <div className="mt-2 font-display text-xl leading-tight tracking-tight">
                  {org.name}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground line-clamp-2">{org.blurb}</div>
                <div
                  className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--brand-accent)" }}
                >
                  {org.teams.length} teams <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
              <div
                className="pointer-events-none absolute -bottom-6 -right-3 font-display text-[10rem] leading-none tracking-tighter opacity-[0.06]"
                style={{ color: "var(--brand-accent)" }}
              >
                {org.shortName[0]}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
