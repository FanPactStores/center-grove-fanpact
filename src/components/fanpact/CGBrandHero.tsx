import { Link } from "@tanstack/react-router";
import { GraduationCap, ShoppingBag } from "lucide-react";
import heroAsset from "@/assets/cg-schools-hero.jpg.asset.json";
import { useCGSettings } from "@/lib/cg-settings";
import { FanPactLogo } from "@/components/fanpact/FanPactLogo";

/**
 * Center Grove's year-round brand hero, laid out like the FanPact home hero:
 * pill, logo, large display line, tagline, body and two buttons over the photo collage.
 */
export function CGBrandHero() {
  const leaguesOn = useCGSettings().show.page;
  return (
    <section className="relative isolate overflow-hidden" data-testid="cg-brand-hero">
      <img
        src={heroAsset.url}
        alt="Center Grove students in red and white at an evening football game, band practice, choir, classrooms and clubs"
        className="absolute inset-0 -z-10 h-full w-full object-cover"
        width={1920}
        height={1080}
        fetchPriority="high"
      />
      <div className="absolute inset-0 -z-10 bg-linear-to-r from-black/90 via-black/70 to-black/35" />
      <div className="mx-auto flex max-w-7xl flex-col justify-center px-4 pb-16 pt-14 lg:px-8 lg:pb-24 lg:pt-24">
        <div className="max-w-5xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/30 px-3 py-1 text-[11px] uppercase tracking-[0.22em] text-white/90 backdrop-blur">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--brand-accent)" }} />
            Center Grove's Community Commerce Fundraiser
          </div>
          <div className="mb-6">
            <FanPactLogo variant="white" height={44} />
          </div>
          <h1 className="font-display text-[clamp(2.25rem,6.2vw,5.5rem)] leading-[1.02] tracking-tight text-white">
            WHERE YOUR EVERYDAY HOUSEHOLD PURCHASES{" "}
            <span className="underline decoration-[var(--brand-accent)] decoration-[0.09em] underline-offset-[0.1em]">
              SUPPORT CENTER GROVE YOUTH PROGRAMS
            </span>
          </h1>
          <div className="mt-6 flex flex-col gap-1 font-display text-lg font-bold tracking-tight text-white md:flex-row md:flex-wrap md:gap-x-4 md:text-2xl">
            <span>Athletics.</span>
            <span>Performing Arts.</span>
            <span>School Clubs.</span>
            {leaguesOn ? <span>Summer Youth Leagues.</span> : null}
          </div>
          <p className="mt-6 max-w-2xl text-base text-white/90 md:text-lg">
            60% of net earnings flows to the youth participants and programs you choose. No extra cost. No behavior
            change required. Just switch where you already shop.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/center-grove/shop"
              className="inline-flex items-center gap-2 rounded-md px-6 py-4 text-sm font-semibold uppercase tracking-wider shadow-xl"
              style={{ background: "var(--brand-accent)", color: "var(--gold-foreground)" }}
            >
              <ShoppingBag className="h-5 w-5" />
              Shop everyday products
            </Link>
            <Link
              to="/center-grove/schools"
              className="inline-flex items-center gap-2 rounded-md border border-white/40 bg-white/10 px-6 py-4 text-sm font-semibold uppercase tracking-wider text-white backdrop-blur hover:bg-white/20"
            >
              <GraduationCap className="h-5 w-5" />
              Choose a school
            </Link>
          </div>
          <p className="mt-8 max-w-xl text-[11px] text-white/70">
            Center Grove × FanPact is a community storefront. Demo experience; all products and contributions
            are illustrative.
          </p>
        </div>
      </div>
    </section>
  );
}
