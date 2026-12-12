import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Menu, X, Home, User } from "lucide-react";
import { useEffect, useState } from "react";
import { STORES } from "@/data/stores";
import { CATEGORIES } from "@/data/categories";
import { FanPactLogo } from "@/components/fanpact/FanPactLogo";
import { NavSearchBar } from "@/components/fanpact/SearchBar";
import { CGDesignationBanner } from "./CGDesignationBanner";
import { onCGAuthEvent, useCGSession } from "@/lib/cg-auth";
import { CGCartMenu } from "./CGCartMenu";
import { Button } from "@/components/ui/button";
import { useCGSettings } from "@/lib/cg-settings";
import { cgNavItems } from "@/lib/cg-summer";

const ALL_NAV = [
  { label: "SHOP", to: "/center-grove/shop" },
  { label: "SCHOOLS", to: "/center-grove/schools" },
  { label: "LEAGUES", to: "/center-grove/summer-youth-leagues" },
  { label: "EVENTS", to: "/center-grove/events" },
  { label: "REWARDS", to: "/center-grove/team-card" },
  { label: "SPONSORS", to: "/center-grove/sponsors" },
] as const;

/**
 * Center Grove-only header: the shared cause header plus a
 * "Sign in" / "My account" link next to the cart.
 */
export function CGStoreHeader() {
  const store = STORES["center-grove"];
  // "Leagues" follows the storefront's summer leagues switch.
  const NAV = cgNavItems(ALL_NAV, useCGSettings().settings);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { session } = useCGSession();
  const signedIn = !!session;
  const router = useRouter();
  const queryClient = useQueryClient();

  // Keep pages and cached account data in step with sign-in and sign-out.
  useEffect(
    () =>
      onCGAuthEvent((event) => {
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        void router.invalidate();
        if (event !== "SIGNED_OUT") void queryClient.invalidateQueries({ queryKey: ["cg"] });
      }),
    [router, queryClient],
  );

  const accountLink = signedIn ? (
    <Link
      to="/center-grove/account"
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold tracking-wide transition-colors hover:bg-muted"
    >
      <User className="h-4 w-4 shrink-0" style={{ color: "var(--brand-accent)" }} />
      My account
    </Link>
  ) : (
    <Link
      to="/center-grove/sign-in"
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold tracking-wide transition-colors hover:bg-muted"
    >
      <User className="h-4 w-4 shrink-0" style={{ color: "var(--brand-accent)" }} />
      Sign in
    </Link>
  );

  return (
    // Phones: only the row with the cart stays pinned; search, categories and the
    // designation bar scroll away. From md up the whole header stays pinned as before.
    <header className="contents md:sticky md:top-0 md:z-50 md:block">
      {/* TOP BAR (+ phone menu) */}
      <div className="sticky top-0 z-50 md:static" data-testid="cg-header-top">
      <div className="border-b border-border bg-[var(--surface)]">
        <div className="mx-auto flex h-16 max-w-7xl items-center px-4 lg:px-8">
          <Link
            to="/"
            className="group relative mr-3 hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
          >
            <Home className="h-4 w-4 shrink-0" />
            <span className="hidden font-medium xl:inline">FanPact</span>
            <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-max -translate-x-1/2 rounded bg-black px-2 py-1 text-[11px] text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
              Back to FanPact Home
            </span>
          </Link>

          <Link
            to="/center-grove"
            className="flex shrink-0 items-center gap-3 rounded-md px-2 py-1"
            style={{ background: "var(--brand)" }}
          >
            <FanPactLogo variant="white" height={32} />
            <span
              style={{
                borderLeft: "1px solid rgba(255,255,255,0.3)",
                paddingLeft: "12px",
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "1.6px",
                color: "white",
              }}
            >
              {store.marks.word}
            </span>
          </Link>

          <nav aria-label="Center Grove navigation" className="ml-4 hidden min-w-0 flex-1 items-center justify-center gap-4 lg:flex xl:ml-12 xl:gap-8">
            {NAV.map((n) => (
              <Link
                key={n.label}
                to={n.to}
                className="shrink-0 whitespace-nowrap text-xs font-bold tracking-widest transition-colors hover:opacity-80"
                activeProps={{ style: { color: "var(--brand-accent)" } }}
                style={{ color: "var(--muted-foreground)" }}
              >
                {n.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            <span className="hidden sm:inline-flex">{accountLink}</span>
            <CGCartMenu userId={session?.user.id ?? null} />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Menu"
              aria-expanded={mobileOpen}
              aria-controls="cg-mobile-navigation"
              onClick={() => setMobileOpen((v) => !v)}
              className="ml-1 rounded-md p-2 lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>
      </div>

      {/* MOBILE MENU */}
      {mobileOpen && (
        <div id="cg-mobile-navigation" className="border-b border-border bg-[var(--surface)] lg:hidden">
          <nav aria-label="Center Grove mobile navigation" className="mx-auto max-h-[calc(100dvh-4rem)] max-w-7xl overflow-y-auto px-4 py-3">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm text-muted-foreground"
            >
              FanPact Home →
            </Link>
            {NAV.map((n) => (
              <Link
                key={n.label}
                to={n.to}
                onClick={() => setMobileOpen(false)}
                className="block py-2 text-sm font-semibold"
              >
                {n.label}
              </Link>
            ))}
            <Link
              to={signedIn ? "/center-grove/account" : "/center-grove/sign-in"}
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-semibold"
            >
              {signedIn ? "My account" : "Sign in"}
            </Link>
          </nav>
        </div>
      )}

      </div>

      {/* SEARCH ROW */}
      <div className="border-b border-border bg-muted/40 px-4 py-2.5 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <NavSearchBar basePath={store.basePath} />
        </div>
      </div>

      {/* CATEGORY STRIP */}
      <div className="hidden border-b border-white/10 bg-black md:block">
        <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2 lg:px-8">
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              to="/center-grove/shop/$category"
              params={{ category: c.slug }}
              className="shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              {c.name}
            </Link>
          ))}
        </div>
      </div>

      <CGDesignationBanner />
    </header>
  );
}
