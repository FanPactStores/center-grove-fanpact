import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { CGDesignateButton, cgActivityDesignation } from "@/components/fanpact/CGSchoolUI";
import { CGSupportingBar } from "@/components/fanpact/CGThanksNotice";
import { CG_ACTIVITY_CATEGORY_LABEL, getCGActivity, getCGSchool } from "@/data/center-grove-schools";

export const Route = createFileRoute("/center-grove/schools/$school/$activity")({
  loader: ({ params }) => {
    const school = getCGSchool(params.school);
    const activity = getCGActivity(params.school, params.activity);
    if (!school || !activity) throw notFound();
    return { school, activity };
  },
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.activity.name} — ${loaderData.school.name} — Center Grove × FanPact`
      : "Activity — Center Grove × FanPact";
    const description = loaderData
      ? `Support ${loaderData.activity.name} at ${loaderData.school.name} with every purchase.`
      : "Center Grove school activity.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        ...(loaderData ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  errorComponent: ActivityError,
  notFoundComponent: ActivityNotFound,
  component: ActivityDetail,
});

function Missing() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-24 text-center lg:px-8">
      <h1 className="font-display text-4xl tracking-tight">Activity not found</h1>
      <Link to="/center-grove/schools" className="mt-6 inline-block text-sm underline">
        All schools
      </Link>
    </main>
  );
}

function ActivityError() {
  return <Missing />;
}

function ActivityNotFound() {
  return <Missing />;
}

function ActivityDetail() {
  const { school, activity } = Route.useLoaderData();
  return (
    <main>
      <section className="border-b border-border" style={{ background: "var(--brand)", color: "var(--brand-foreground)" }}>
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
          <nav className="text-xs uppercase tracking-[0.18em] opacity-80">
            <Link to="/center-grove/schools" className="hover:opacity-100">Schools</Link>
            <span className="mx-2 opacity-60">/</span>
            <Link to="/center-grove/schools/$school" params={{ school: school.slug }} className="hover:opacity-100">
              {school.name}
            </Link>
          </nav>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-[0.22em] opacity-70">
                {CG_ACTIVITY_CATEGORY_LABEL[activity.category]} · {school.shortName}
              </div>
              <h1 className="mt-2 font-display text-5xl tracking-tight md:text-6xl">{activity.name}</h1>
              <p className="mt-3 max-w-xl opacity-85">
                Contributions are paid to the {school.payeeName} and credited to {activity.name}.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-md bg-white/10 px-3 py-1.5 text-[10px] uppercase tracking-widest backdrop-blur">
                Designation code: <span className="font-mono">{activity.designationCode}</span>
              </div>
            </div>
            <CGDesignateButton designation={cgActivityDesignation(school, activity)} label="Designate this activity" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-12 lg:px-8">
        <div className="rounded-2xl border border-border bg-card p-6">
          <h2 className="font-display text-2xl tracking-tight">Support the whole activity</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            To protect our kids, Center Grove does not publish the names of individual students. Designate{" "}
            {activity.name} and your contribution supports everyone who takes part.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Supporting your own child?{" "}
            <Link to="/center-grove/account" className="font-semibold text-foreground underline">
              Sign in and add them from your dashboard.
            </Link>
          </p>
        </div>
      </section>
      <CGSupportingBar designations={[cgActivityDesignation(school, activity)]} />
    </main>
  );
}
