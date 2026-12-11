import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Minus, Plus, ShoppingBag } from "lucide-react";
import { useCGSession } from "@/lib/cg-auth";
import { driveDateLabel, driveDateRangeLabel, driveDayLabel, type CGDrive, type CGDrivePhase } from "@/lib/cg-drive-phase";
import { cgDriveNotifyMe } from "@/lib/cg-drive-phase.functions";
import { CGDriveCounter } from "./CGDriveCounter";

const primary =
  "inline-flex items-center justify-center gap-2 rounded-md px-5 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg disabled:opacity-60";
const primaryStyle = { background: "var(--brand-accent)", color: "var(--gold-foreground)" };
const ghost =
  "inline-flex items-center justify-center gap-2 rounded-md border border-white/30 bg-white/5 px-5 py-3 text-sm font-semibold uppercase tracking-wider text-white backdrop-blur hover:bg-white/10";

const DRIVE_INTRO_HEADING = "What is the Pantry Drive?";
const DRIVE_INTRO_SHORT =
  "Four times a year, Center Grove families stock up together. Because FanPact buys by the case, Pantry Drive prices come in below typical store prices, and the bigger margin means more goes to your student and their school.";
const DRIVE_INTRO_FULL = `${DRIVE_INTRO_SHORT} Build your list once, pay at checkout, and pick everything up in one trip.`;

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
    <div className="mt-6 rounded-xl border border-white/20 bg-white/5 p-4 sm:p-5">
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

/**
 * The Pantry Drive panel shown directly under the year-round brand hero.
 * Wording follows the drive phase; nothing shows when there is no drive to talk about.
 */
export function CGDrivePanel({ phase, drive }: { phase: CGDrivePhase; drive: CGDrive | null }) {
  if (!drive || (phase === "closed" && !drive.nextOpens)) return null;
  const headline =
    phase === "open"
      ? "Stock up for the quarter. Raise more for your team."
      : phase === "before"
        ? `The Pantry Drive opens ${driveDayLabel(drive.opensAt)}`
        : `Next drive opens ${driveDateLabel(drive.nextOpens ?? "")}`;

  return (
    <section
      className="border-b border-white/10 text-white"
      style={{ background: "var(--brand)" }}
      data-testid="cg-hero"
      data-phase={phase}
      aria-labelledby="cg-drive-panel-title"
    >
      <div className="mx-auto max-w-7xl px-4 py-10 lg:px-8 lg:py-14">
        {phase === "before" ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-white/75">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--brand-accent)" }} />
                Quarterly Pantry Drive
              </div>
              <h2 id="cg-drive-panel-title" className="mt-3 font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[0.98] tracking-tight">
                {headline}
              </h2>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link to="/center-grove/register" className={primary} style={primaryStyle}>
                  Create your account
                </Link>
              </div>
              <div className="mt-5">
                <CGDriveCounter tone="dark" />
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/5 p-5 sm:p-6" data-testid="cg-drive-explainer">
              <h3 className="font-display text-xl tracking-tight text-white sm:text-2xl">{DRIVE_INTRO_HEADING}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-white/85 sm:text-base">{DRIVE_INTRO_FULL}</p>
              <p className="mt-3 border-t border-white/15 pt-3 text-sm font-semibold text-white">
                Next drive: {driveDateRangeLabel(drive.opensAt, drive.closesAt)}. Create your account now so your list is ready on day one.
              </p>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-white/75">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--brand-accent)" }} />
              Quarterly Pantry Drive
            </div>

            {phase === "closed" ? (
              <div className="mt-4 max-w-2xl" data-testid="cg-drive-explainer">
                <h3 className="font-display text-xl tracking-tight text-white sm:text-2xl">{DRIVE_INTRO_HEADING}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/85 sm:text-base">{DRIVE_INTRO_SHORT}</p>
              </div>
            ) : null}

            <h2
              id="cg-drive-panel-title"
              className={`${phase === "closed" ? "mt-5" : "mt-3"} font-display text-[clamp(2rem,4.5vw,3.5rem)] leading-[0.98] tracking-tight`}
            >
              {headline}
            </h2>

            {phase === "open" ? (
              <>
              <p className="mt-4 max-w-xl text-base text-white/85 md:text-lg">
                Buying together lets us buy by the case, so you pay less than retail and more goes to your student.
              </p>
              <div className="mt-5 max-w-xl">
                <CGDriveCounter tone="dark" />
              </div>
              <HouseholdQuestion />
              <p className="mt-4 text-sm text-white/85">
                Just need a few things?{" "}
                <Link to="/center-grove/shop" className="font-semibold text-white underline underline-offset-2">
                  Shop everyday products anytime
                </Link>
              </p>
              </>
            ) : (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link to="/center-grove/shop" className={primary} style={primaryStyle}>
                  <ShoppingBag className="h-4 w-4" />
                  Shop everyday products
                </Link>
                <NotifyMe />
                <div className="w-full max-w-xl">
                  <CGDriveCounter tone="dark" />
                </div>
              </div>
            )}
          </div>
        )}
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
