import { CGEverydayEssentialsGrid } from "@/components/fanpact/CGEverydayEssentialsGrid";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { CGBrandHero } from "@/components/fanpact/CGBrandHero";
import { CGDriveHowItWorks, CGDrivePanel } from "@/components/fanpact/CGDriveHero";
import { CGSchoolCards } from "@/components/fanpact/CGSchoolUI";
import heroAsset from "@/assets/cg-schools-hero.jpg.asset.json";
import { useCGDrive } from "@/lib/cg-drive-status";
import { STORES } from "@/data/stores";
import { CATEGORIES } from "@/data/categories";
import { YourRegulars } from "@/components/fanpact/YourRegulars";
import { EnterprisePartnerBanner } from "@/components/EnterprisePartnerBanner";
import { cgEssentialsPhotosQuery } from "@/lib/cg-essentials-queries";

export const Route = createFileRoute("/center-grove/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(cgEssentialsPhotosQuery),
  head: () => ({
    meta: [
      { title: "Center Grove × FanPact" },
      { name: "description", content: "Your everyday household purchases support Center Grove youth programs: athletics, performing arts, school clubs and summer youth leagues. 60% of net earnings flows to the school or activity you choose." },
      { property: "og:title", content: "Center Grove × FanPact" },
      { property: "og:description", content: "Where your everyday household purchases support Center Grove youth programs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      ...(heroAsset.url.startsWith("https://")
        ? [
            { property: "og:image", content: heroAsset.url },
            { name: "twitter:image", content: heroAsset.url },
          ]
        : []),
    ],
  }),
  component: CenterGroveHome,
});


function CenterGroveHome() {
  const store = STORES["center-grove"];
  const { status, phase } = useCGDrive();

  return (
    <main className="bg-background">
      <CGBrandHero />
      <CGDrivePanel phase={phase} drive={status?.drive ?? null} />

      {status && phase === "open" ? <CGDriveHowItWorks pickupEstimate={status.drive.pickupEstimate} /> : null}

      {/* SCHOOL SELECTOR */}
      <section id="schools" className="border-y border-border bg-[var(--surface-2)]">
        <div className="mx-auto max-w-7xl px-4 py-20 lg:px-8">
          <div className="mb-10 text-center">
            <div className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
              9 Center Grove schools - 5,400+ student participants - 4,500+ family households
            </div>
            <h2
              className="mt-3 font-display text-4xl tracking-tight md:text-5xl"
              style={{ color: "var(--brand-accent)" }}
            >
              Choose where your contributions go
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
              Pick a school - then drill into the specific activity or youth participant you want to support. Your
              designation is attached to every purchase automatically.
            </p>
          </div>
          <CGSchoolCards withLeagues />
        </div>
      </section>

      <EnterprisePartnerBanner store="center-grove" />

      {/* EVERYDAY ESSENTIALS */}
      <CGEverydayEssentialsGrid id="everyday-essentials" />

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
                <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-white">
                  Shop <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </Link>
          ))}
        </div>

      </section>

      {/* YOUR REGULARS — appears when list has 3+ items */}
      <YourRegulars store={store} />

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
            { n: "1", t: "Pick Your School",
              d: "Choose a school, then drill into the specific activity and/or youth participant you want to support." },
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
