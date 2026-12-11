import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Minus, Plus, ShoppingBag, Users, LayoutGrid } from "lucide-react";
import cgHero from "@/assets/cg-community.jpg";
import { useCGSession } from "@/lib/cg-auth";
import { driveDateLabel, driveDayLabel, type CGDrive, type CGDrivePhase } from "@/lib/cg-drive-phase";
import { cgDriveNotifyMe } from "@/lib/cg-drive-phase.functions";

const primary =
  "inline-flex items-center justify-center gap-2 rounded-md px-5 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg disabled:opacity-60";
const primaryStyle = { background: "var(--brand-accent)", color: "var(--gold-foreground)" };
const ghost =
  "inline-flex items-center justify-center gap-2 rounded-md border border-white/30 bg-white/5 px-5 py-3 text-sm font-semibold uppercase tracking-wider text-white backdrop-blur hover:bg-white/10";

function Stepper({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  const clamp = (n: number) => Math.min(12, Math.max(min, n));
  return (
    <div className="inline-flex items-center gap-2" role="group" aria-label={label}>
      <span className="text-sm font-semibold">{label}</span>
      <span className="inline-flex items-center rounded-md border border-white/30 bg-black/30">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} className="p-2.5 disabled:opacity-40" disabled={value <= min} onClick={() => onChange(clamp(value - 1))}>
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-7 text-center text-base font-bold tabular-nums" data-testid={`cg-hero-${label.toLowerCase()}`}>{value}</span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} className="p-2.5 disabled:opacity-40" disabled={value >= 12} onClick={() => onChange(clamp(value + 1))}>
          <Plus className="h-4 w-4" />
        </button>
      </span>
    </div>
  );
}

function HouseholdQuestion() {
  const navigate = useNavigate();
  const { ready, session } = useCGSession();
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(2);

  const build = () => {
    if (ready && session) void navigate({ to: "/center-grove/pantry-drive", search: { adults, children } });
    // Sign in first; the numbers ride along and land on the household step afterwards.
    else void navigate({ to: "/center-grove/sign-in", search: { next: "pantry-drive", adults, children } });
  };

  return (
    <div className="mt-6 rounded-xl border border-white/20 bg-black/35 p-4 backdrop-blur sm:p-5">
      <p className="text-base font-semibold">How many in your home?</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Stepper label="Adults" value={adults} min={1} onChange={setAdults} />
        <Stepper label="Kids" value={children} min={0} onChange={setChildren} />
        <button type="button" className={`${primary} w-full sm:w-auto`} style={primaryStyle} onClick={build}>
          Build my list <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function NotifyMe() {
  const notify = useServerFn(cgDriveNotifyMe);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const save = useMutation({ mutationFn: (address: string) => notify({ data: { email: address } }) });

  if (save.isSuccess) {
    return <p className="text-sm font-semibold text-white" role="status">Thanks. We'll email you when the next drive opens.</p>;
  }
  if (!open) {
    return (
      <button type="button" className={ghost} onClick={() => setOpen(true)}>
        Notify me
      </button>
    );
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(email.trim());
  };
  return (
    <form onSubmit={submit} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <label htmlFor="cg-drive-notify-email" className="sr-only">Email</label>
      <input
        id="cg-drive-notify-email"
        type="email"
        required
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="min-w-0 flex-1 rounded-md border border-white/30 bg-white px-3 py-3 text-sm text-black sm:w-64 sm:flex-none"
      />
      <button type="submit" className={ghost} disabled={save.isPending}>
        {save.isPending ? "Saving…" : "Notify me"}
      </button>
      {save.isError ? <p className="w-full text-sm text-white" role="alert">We couldn't save your email. Please try again.</p> : null}
    </form>
  );
}

/** Center Grove home hero: same photo and gold display type, wording by drive phase. */
export function CGDriveHero({ phase, drive, eyebrow }: { phase: CGDrivePhase; drive: CGDrive | null; eyebrow: string }) {
  const headline =
    !drive ? (
      <>Our families.<br />Our future.</>
    ) : phase === "open" ? (
      "Stock up for the quarter. Raise more for your team."
    ) : phase === "before" ? (
      `The Pantry Drive opens ${driveDayLabel(drive.opensAt)}`
    ) : drive.nextOpens ? (
      `Next drive opens ${driveDateLabel(drive.nextOpens)}`
    ) : (
      <>Our families.<br />Our future.</>
    );
  const big = !drive || (phase === "closed" && !drive.nextOpens);

  return (
    <section className="relative isolate overflow-hidden" data-testid="cg-hero" data-phase={drive ? phase : "none"}>
      <img
        src={cgHero}
        alt="Youth athletes from Center Grove community sports at golden hour"
        className="absolute inset-0 -z-10 h-full w-full object-cover"
        width={1920}
        height={1080}
        fetchPriority="high"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/65 to-black/45" />

      <div className="mx-auto max-w-7xl px-4 pb-20 pt-16 lg:px-8 lg:pb-28 lg:pt-28">
        <div className="max-w-3xl text-white">
          <div className="text-xs uppercase tracking-[0.22em] text-white/70">{eyebrow}</div>
          <h1
            className={`mt-5 font-display leading-[0.95] tracking-tight ${big ? "text-[clamp(3rem,8vw,7rem)]" : "text-[clamp(2.5rem,6.5vw,5.25rem)]"}`}
            style={{ color: "var(--brand-accent)" }}
          >
            {headline}
          </h1>

          {drive && phase === "open" ? (
            <>
              <p className="mt-6 max-w-xl text-base text-white/85 md:text-lg">
                Buying together lets us buy by the case, so you pay less than retail and more goes to your athlete.
              </p>
              <HouseholdQuestion />
              <p className="mt-4 text-sm text-white/85">
                Just need a few things?{" "}
                <Link to="/center-grove/shop" className="font-semibold text-white underline underline-offset-2">
                  Shop everyday products anytime
                </Link>
              </p>
            </>
          ) : (
            <>
              <p className="mt-6 max-w-xl text-base text-white/85 md:text-lg">
                Shop the everyday products you already buy. 60% of net earnings flows directly to the Center Grove
                team, club, or athlete you designate — no extra cost, no fundraising ask.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {drive && phase === "before" ? (
                  <Link to="/center-grove/register" className={primary} style={primaryStyle}>
                    Create your account
                  </Link>
                ) : drive && phase === "closed" ? (
                  <>
                    <Link to="/center-grove/shop" className={primary} style={primaryStyle}>
                      <ShoppingBag className="h-4 w-4" />
                      Shop everyday products
                    </Link>
                    <NotifyMe />
                  </>
                ) : (
                  <>
                    <a href="#everyday-essentials" className={primary} style={primaryStyle}>
                      <ShoppingBag className="h-4 w-4" />
                      Shop Now
                    </a>
                    <Link to="/center-grove/orgs" className={ghost}>
                      <Users className="h-4 w-4" />
                      Designate a Team
                    </Link>
                    <a href="#categories" className={ghost}>
                      <LayoutGrid className="h-4 w-4" />
                      Shop Categories
                    </a>
                  </>
                )}
              </div>
            </>
          )}

          <p className="mt-5 max-w-xl text-[11px] text-white/55">
            Center Grove Community Alliance is a community storefront. Demo experience; all products and
            contributions are illustrative.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Shown under the hero while the drive is open. */
export function CGDriveHowItWorks({ pickupEstimate }: { pickupEstimate: string }) {
  const steps = [
    { t: "Build your list", d: "Tell us who's in your home and we'll start a list you can change." },
    { t: "Pay at checkout", d: "One order for the quarter, at bulk prices." },
    { t: `Pick up around ${pickupEstimate}`, d: "Collect your order at Center Grove High School." },
  ];
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 lg:px-8 lg:py-16" aria-labelledby="cg-drive-how">
      <h2 id="cg-drive-how" className="text-center font-display text-3xl tracking-tight md:text-4xl" style={{ color: "var(--brand-accent)" }}>
        How the Pantry Drive works
      </h2>
      <ol className="mt-8 grid gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.t} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 rounded-2xl border border-border bg-card p-5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-lg"
              style={{ background: "var(--brand-accent)", color: "var(--gold-foreground)" }}
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-xl tracking-tight">{s.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{s.d}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
