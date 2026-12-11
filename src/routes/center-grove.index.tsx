import { EverydayEssentialsGrid } from "@/components/fanpact/EverydayEssentialsGrid";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { CGDriveHero, CGDriveHowItWorks } from "@/components/fanpact/CGDriveHero";
import { useCGDrive } from "@/lib/cg-drive-status";
import { STORES } from "@/data/stores";
import { CATEGORIES } from "@/data/categories";
import { CG_ORGS } from "@/data/center-grove-orgs";
import { YourRegulars } from "@/components/fanpact/YourRegulars";
import { EnterprisePartnerBanner } from "@/components/EnterprisePartnerBanner";

export const Route = createFileRoute("/center-grove/")({
  head: () => ({
    meta: [
      { title: "Center Grove Community Alliance × FanPact" },
      { name: "description", content: "Shop everyday products through the Center Grove FanPact storefront and fund youth athletics, performing arts, and STEM programs across the Center Grove community." },
      { property: "og:title", content: "Center Grove Community Alliance × FanPact" },
      { property: "og:description", content: "Our families. Our fund. Our future." },
    ],
  }),
  component: CenterGroveHome,
});


function CenterGroveHome() {
  const store = STORES["center-grove"];
  const { status, phase } = useCGDrive();
  const totalPlayers = CG_ORGS.reduce(
    (s, o) => s + o.teams.reduce((ss, t) => ss + t.playerCount, 0),
    0,
  );

  return (
    <main className="bg-background">
      <CGDriveHero phase={phase} drive={status?.drive ?? null} eyebrow={store.heroEyebrow} />

      {status && phase === "open" ? <CGDriveHowItWorks pickupEstimate={status.drive.pickupEstimate} /> : null}

      {/* ORG SELECTOR */}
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

      <EnterprisePartnerBanner store="center-grove" />

      {/* CATEGORIES */}
      <section id="categories" className="mx-auto max-w-7xl px-4 py-24 lg:px-8">
        <div className="mb-3 text-center">
          <h2
            className="font-display text-4xl tracking-tight md:text-5xl"
            style={{ color: "var(--brand-accent)" }}
          >
            Start Shopping by Category
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            Browse thousands of everyday products from trusted brands. You're not spending more —
            just switching where you shop.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              to="/center-grove/shop/$category"
              params={{ category: c.slug }}
              className="group relative flex aspect-square flex-col justify-end overflow-hidden rounded-xl bg-stone-900 p-4 text-white shadow-md transition-all hover:-translate-y-0.5 hover:shadow-xl"
            >
              <img
                src={c.image}
                alt={c.name}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover opacity-70 transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/10" />
              <div className="relative">
                <div className="font-display text-[10px] uppercase tracking-widest opacity-70">
                  {c.short}
                </div>
                <div className="mt-1 text-sm font-semibold leading-tight">{c.name}</div>
                <div
                  className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--brand-accent)" }}
                >
                  Shop <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </Link>
          ))}
        </div>

      </section>

      {/* YOUR REGULARS — appears when list has 3+ items */}
      <YourRegulars store={store} />

      {/* FEATURED PRODUCTS */}
      <EverydayEssentialsGrid id="everyday-essentials" basePath={store.basePath} supportsName="Center Grove" />

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-24 lg:px-8">
        <div className="mb-12 text-center">
          <h2
            className="font-display text-4xl tracking-tight md:text-5xl"
            style={{ color: "var(--brand-accent)" }}
          >
            How FanPact Works for Center Grove
          </h2>
          <p className="mt-3 text-muted-foreground">Three simple steps. Designate once, contribute forever.</p>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { n: "1", t: "Pick Your Team",
              d: "Choose an organization, then drill into the specific team or athlete you want to support." },
            { n: "2", t: "Shop Everyday Products",
              d: "Browse the Center Grove storefront for the brands you already buy." },
            { n: "3", t: "Contributions Flow Automatically",
              d: "60% of net earnings is allocated to your designation — every purchase, every time." },
          ].map((s, i) => (
            <div key={s.n} className="rounded-2xl border border-border bg-card p-8 text-center">
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full font-display text-lg"
                style={{ background: "var(--brand-accent)", color: "var(--gold-foreground)" }}
              >
                {i + 1}
              </div>
              <h3 className="mt-4 font-display text-2xl tracking-tight">{s.t}</h3>
              <p className="mt-3 text-sm text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
