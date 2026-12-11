// Pantry Drive calendar rules for Center Grove: which phase the drive is in and
// the wording of the countdown strip. Pure functions, shared by pages and tests.

export type CGDrivePhase = "before" | "open" | "closed";
export type CGDriveDemoPhase = "auto" | CGDrivePhase;
export const CG_DRIVE_DEMO_PHASES: readonly CGDriveDemoPhase[] = ["auto", "before", "open", "closed"];

export type CGDrive = {
  name: string;
  /** ISO instants; the drive runs on Central time. */
  opensAt: string;
  closesAt: string;
  pickupEstimate: string;
  /** Calendar date (YYYY-MM-DD) of the next drive, if known. */
  nextOpens: string | null;
  demoPhase: CGDriveDemoPhase;
};

export const CG_DRIVE_TIME_ZONE = "America/Chicago";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** In the last 3 days the strip turns to the warning colour and shows hours. */
export const CG_DRIVE_URGENT_MS = 3 * DAY;

/** The phase from the calendar alone: before the opening, open through the closing minute, then closed. */
export function driveCalendarPhase(drive: Pick<CGDrive, "opensAt" | "closesAt">, nowMs: number): CGDrivePhase {
  if (nowMs < Date.parse(drive.opensAt)) return "before";
  if (nowMs > Date.parse(drive.closesAt)) return "closed";
  return "open";
}

/** The phase the site shows: the admin's demo choice, or the calendar when it is Auto. */
export function drivePhase(drive: CGDrive, nowMs: number): CGDrivePhase {
  return drive.demoPhase === "auto" ? driveCalendarPhase(drive, nowMs) : drive.demoPhase;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "12 days" normally; in the last 3 days "2 days 5 hours" or "5 hours". */
export function driveCountdown(closesAt: string, nowMs: number): { text: string; urgent: boolean } {
  const left = Date.parse(closesAt) - nowMs;
  if (left <= 0) return { text: "less than an hour", urgent: true };
  const days = Math.floor(left / DAY);
  if (left > CG_DRIVE_URGENT_MS) return { text: plural(days, "day"), urgent: false };
  const hours = Math.floor((left - days * DAY) / HOUR);
  if (days === 0 && hours === 0) return { text: "less than an hour", urgent: true };
  const parts = [days > 0 ? plural(days, "day") : "", hours > 0 ? plural(hours, "hour") : ""].filter(Boolean);
  return { text: parts.join(" "), urgent: true };
}

/** "January 7": the Central-time calendar day of an instant. */
export function driveDayLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: CG_DRIVE_TIME_ZONE }).format(
    new Date(iso),
  );
}

/** "April 7" from a plain calendar date. */
export function driveDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** "January 7-31" (or "January 25-February 10" across months) in Central time. */
export function driveDateRangeLabel(opensAt: string, closesAt: string): string {
  const parts = (iso: string) => {
    const list = new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      timeZone: CG_DRIVE_TIME_ZONE,
    }).formatToParts(new Date(iso));
    return {
      month: list.find((p) => p.type === "month")?.value ?? "",
      day: list.find((p) => p.type === "day")?.value ?? "",
    };
  };
  const open = parts(opensAt);
  const close = parts(closesAt);
  if (open.month === close.month) {
    return open.day === close.day ? `${open.month} ${open.day}` : `${open.month} ${open.day}-${close.day}`;
  }
  return `${open.month} ${open.day}-${close.month} ${close.day}`;
}

export type CGDriveOrdering = {
  phase: CGDrivePhase;
  /** Before and open: the family can build and edit the list. Closed: read-only. */
  canEditList: boolean;
  /** Only while open: add to cart, drive checkout, start another order. */
  canOrder: boolean;
  /** Why ordering is locked, in the family's words; null while open. */
  message: string | null;
};

/**
 * What a family may do with the Pantry Drive right now. Shared by the screens and by the
 * server before it opens Stripe checkout. An unknown drive (a failed read) counts as closed.
 */
export function driveOrdering(drive: CGDrive | null, nowMs: number): CGDriveOrdering {
  if (!drive) return { phase: "closed", canEditList: false, canOrder: false, message: "The Pantry Drive is closed." };
  const phase = drivePhase(drive, nowMs);
  if (phase === "open") return { phase, canEditList: true, canOrder: true, message: null };
  if (phase === "before") {
    return { phase, canEditList: true, canOrder: false, message: `Ordering opens ${driveDayLabel(drive.opensAt)}.` };
  }
  const next = drive.nextOpens ? ` Next drive opens ${driveDateLabel(drive.nextOpens)}.` : "";
  return {
    phase,
    canEditList: false,
    canOrder: false,
    message: `The Pantry Drive closed on ${driveDayLabel(drive.closesAt)}.${next}`,
  };
}

export type CGDriveStrip = { lead: string; middle: string | null; action: string; to: "drive" | "register"; urgent: boolean };

/** The strip above every Center Grove page; null while closed (the events banner returns). */
export function driveStrip(drive: CGDrive, productCount: number, nowMs: number): CGDriveStrip | null {
  const phase = drivePhase(drive, nowMs);
  if (phase === "closed") return null;
  if (phase === "before") {
    return {
      lead: `Pantry Drive opens ${driveDayLabel(drive.opensAt)}`,
      middle: null,
      action: "Create your account now",
      to: "register",
      urgent: false,
    };
  }
  const countdown = driveCountdown(drive.closesAt, nowMs);
  return {
    lead: `Pantry Drive ends in ${countdown.text}`,
    middle: `Bulk prices on ${productCount} everyday items`,
    action: "Start your list",
    to: "drive",
    urgent: countdown.urgent,
  };
}

/** "CGEF", "Baseball 10U": the short name shown on everyday contribution badges. */
export function cgDesigneeShortName(name: string): string {
  if (/education foundation/i.test(name)) return "CGEF";
  // A browser that still holds the old default fund name.
  if (/community alliance fund/i.test(name)) return "CGEF";
  const short = name.replace(/^Center Grove\s+/i, "").trim();
  return short || name;
}
