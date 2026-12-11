import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { CGDesignateButton, cgActivityDesignation, cgSchoolDesignation } from "@/components/fanpact/CGSchoolUI";
import { CGSupportingBar } from "@/components/fanpact/CGThanksNotice";
import { CGEF_NAME, CGEF_TAGLINE } from "@/lib/cg-account-shared";
import { CG_CGEF_DESIGNATION } from "@/lib/cg-designation";
import {
  CG_ACTIVITY_CATEGORY_LABEL,
  cgGeneralFundName,
  CG_SCHOOL_LEVEL_LABEL,
  getCGSchool,
  groupCGActivities,
} from "@/data/center-grove-schools";

export const Route = createFileRoute("/center-grove/schools/$school/")({
  loader: ({ params }) => {
    const school = getCGSchool(params.school);
    if (!school) throw notFound();
    return { school };
  },
  head: ({ loaderData }) => {
    const name = loaderData?.school.name;
    const title = `${name ?? "School"} — Center Grove × FanPact`;
    const description = name
      ? `Support ${name}: designate the school or one of its activities and every purchase contributes.`
      : "Center Grove school.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        ...(name ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  errorComponent: SchoolError,
  notFoundComponent: SchoolNotFound,
  component: SchoolDetail,
});

function Missing() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-24 text-center lg:px-8">
      <h1 className="font-display text-4xl tracking-tight">School not found</h1>
      <Link to="/center-grove/schools" className="mt-6 inline-block text-sm underline">
        All schools
      </Link>
    </main>
  );
}

function SchoolError() {
  return <Missing />;
}

function SchoolNotFound() {
  return <Missing />;
}

function SchoolDetail() {
  const { school } = Route.useLoaderData();
  return (
    <main>
      <section className="border-b border-border" style={{ background: "var(--brand)", color: "var(--brand-foreground)" }}>
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
          <Link to="/center-grove/schools" className="text-xs uppercase tracking-[0.2em] opacity-80 hover:opacity-100">
            ← All schools
          </Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-[0.22em] opacity-70">{CG_SCHOOL_LEVEL_LABEL[school.level]}</div>
              <h1 className="mt-2 font-display text-5xl tracking-tight md:text-6xl">{school.name}</h1>
              <p className="mt-4 max-w-xl opacity-85">
                Designate {school.name} and your contribution goes to the {cgGeneralFundName(school.slug)} (paid to
                the {school.payeeName}). Or pick one activity, or the {CGEF_NAME}, below.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-md bg-white/10 px-3 py-1.5 text-[10px] uppercase tracking-widest backdrop-blur">
                Designation code: <span className="font-mono">{school.designationCode}</span>
              </div>
            </div>
            <CGDesignateButton designation={cgSchoolDesignation(school)} label={`Designate ${school.shortName}`} />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl space-y-10 px-4 py-12 lg:px-8">
        {groupCGActivities(school).map((group) => (
          <div key={group.category}>
            <h2 className="font-display text-3xl tracking-tight">{CG_ACTIVITY_CATEGORY_LABEL[group.category]}</h2>
            <ul className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {group.activities.map((activity) => (
                <li
                  key={activity.slug}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card p-5"
                  data-testid="cg-activity-row"
                >
                  <div className="min-w-0">
                    <Link
                      to="/center-grove/schools/$school/$activity"
                      params={{ school: school.slug, activity: activity.slug }}
                      className="group inline-flex max-w-full items-center gap-1 font-display text-xl tracking-tight hover:underline"
                    >
                      <span className="truncate">{activity.name}</span>
                      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                    <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground">{activity.designationCode}</div>
                  </div>
                  <CGDesignateButton designation={cgActivityDesignation(school, activity)} label="Designate" size="sm" />
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div>
          <h2 className="font-display text-3xl tracking-tight">{CGEF_NAME}</h2>
          <div
            className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card p-5"
            data-testid="cg-school-cgef"
          >
            <div className="min-w-0">
              <div className="font-display text-xl tracking-tight">
                {CGEF_NAME} - {CGEF_TAGLINE}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Choosing the foundation sends 100% of your contribution to it, not to {school.name}.
              </p>
            </div>
            <CGDesignateButton designation={CG_CGEF_DESIGNATION} label="Designate" size="sm" />
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          To protect our kids, Center Grove does not publish the names of individual students. Supporting your own
          child?{" "}
          <Link to="/center-grove/account" className="font-semibold text-foreground underline">
            Sign in and add them from your dashboard.
          </Link>{" "}
          Family or a friend of a student? Ask the family for their personal link.
        </p>
      </section>
      <CGSupportingBar
        designations={[
          cgSchoolDesignation(school),
          ...school.activities.map((activity) => cgActivityDesignation(school, activity)),
          CG_CGEF_DESIGNATION,
        ]}
      />
    </main>
  );
}
