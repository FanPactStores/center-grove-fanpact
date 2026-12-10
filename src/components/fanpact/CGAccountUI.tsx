import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { CGChildStatus } from "@/lib/cg-account-shared";

/** Shared look for Center Grove account pages. */
export function CGPageShell({
  eyebrow,
  title,
  intro,
  width = "max-w-xl",
  children,
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  width?: string;
  children: ReactNode;
}) {
  return (
    <main>
      <section
        className="border-b border-border"
        style={{ background: "var(--brand)", color: "var(--brand-foreground)" }}
      >
        <div className={`mx-auto ${width} px-4 py-10 lg:px-8`}>
          <div className="text-xs uppercase tracking-[0.22em] opacity-70">{eyebrow}</div>
          <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">{title}</h1>
          {intro ? <p className="mt-3 max-w-xl text-sm opacity-85">{intro}</p> : null}
        </div>
      </section>
      <div className={`mx-auto ${width} space-y-6 px-4 py-10 lg:px-8`}>{children}</div>
    </main>
  );
}

export function CGCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      {title ? <h2 className="mb-4 font-display text-2xl tracking-tight">{title}</h2> : null}
      {children}
    </section>
  );
}

export function CGNotice({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "error";
  children: ReactNode;
}) {
  const color =
    tone === "error" ? "var(--destructive)" : tone === "success" ? "var(--community)" : "var(--brand-accent)";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="rounded-md border px-3 py-2 text-sm"
      style={{
        borderColor: `color-mix(in oklab, ${color} 45%, transparent)`,
        background: `color-mix(in oklab, ${color} 10%, transparent)`,
      }}
    >
      {children}
    </div>
  );
}

const STATUS_LABEL: Record<CGChildStatus, string> = {
  verified: "Verified",
  pending: "Pending",
  rejected: "Not approved",
};

export function CGStatusBadge({ status }: { status: CGChildStatus }) {
  const color =
    status === "verified"
      ? "var(--community)"
      : status === "pending"
        ? "var(--brand-accent)"
        : "var(--destructive)";
  return (
    <span
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
      style={{
        borderColor: `color-mix(in oklab, ${color} 55%, transparent)`,
        background: `color-mix(in oklab, ${color} 14%, transparent)`,
      }}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export const cgButtonStyle = { background: "var(--brand)", color: "var(--brand-foreground)" };

/** Fallback shown when an account page fails to load or is not found. */
export function CGAccountProblem({ message }: { message: string }) {
  return (
    <CGPageShell eyebrow="Center Grove account" title="Something went wrong">
      <CGNotice tone="error">{message}</CGNotice>
      <Link to="/center-grove/account" className="text-sm font-semibold underline">
        Go to my account
      </Link>
    </CGPageShell>
  );
}
