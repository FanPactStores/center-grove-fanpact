/**
 * Center Grove: the summer youth leagues switch, where a child's 20% goes
 * (school choice or a summer league), the end-of-school-year reminder, the
 * automatic switch back, and the change log. Client-safe rules shared by the
 * browser, the server and the tests. No database or browser APIs in here.
 */
import { CGEF_NAME, CGEF_SLUG } from "./cg-account-shared";

// ---------------------------------------------------------------------------
// Storefront settings
// ---------------------------------------------------------------------------

export type CGLeagueSeason = {
  slug: string;
  name: string;
  shortName: string;
  /** Calendar dates (YYYY-MM-DD); only the month and day are used, every year. */
  seasonStart: string | null;
  seasonEnd: string | null;
};

export type CGStoreSettings = {
  /** "Summer youth leagues on this storefront". */
  leaguesEnabled: boolean;
  /** Calendar date (YYYY-MM-DD); the same month and day apply every year until an admin changes it. */
  summerReminderDate: string;
  leagues: CGLeagueSeason[];
};

export const CG_DEFAULT_REMINDER_DATE = "2027-05-28";
export const CG_DEFAULT_SEASON = { start: "2027-05-15", end: "2027-07-31" } as const;

/** What every page uses when the settings can't be read: nothing about leagues is shown. */
export const CG_SETTINGS_UNKNOWN: CGStoreSettings = {
  leaguesEnabled: false,
  summerReminderDate: CG_DEFAULT_REMINDER_DATE,
  leagues: [],
};

/**
 * Every league element on the storefront follows the one switch: the Summer
 * Youth Leagues page, the home card, the header link, the Designate dialog's
 * league tab, league options in a child's share choice and the summer reminder.
 */
export function leagueElements(settings: Pick<CGStoreSettings, "leaguesEnabled">) {
  const on = settings.leaguesEnabled === true;
  return { page: on, homeCard: on, headerLink: on, dialogTab: on, designationOption: on, shareOptions: on, reminder: on };
}

/** The header links, without Leagues while the switch is off. */
export function cgNavItems<T extends { to: string }>(items: readonly T[], settings: Pick<CGStoreSettings, "leaguesEnabled">): T[] {
  return leagueElements(settings).headerLink ? [...items] : items.filter((i) => i.to !== CG_LEAGUES_PATH);
}
export const CG_LEAGUES_PATH = "/center-grove/summer-youth-leagues";

// ---------------------------------------------------------------------------
// Dates (Central time calendar days, as "YYYY-MM-DD")
// ---------------------------------------------------------------------------

const CENTRAL_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's calendar date in Center Grove. */
export function centralDate(nowMs: number): string {
  return CENTRAL_DAY.format(new Date(nowMs));
}

export const dateYear = (date: string) => Number(date.slice(0, 4));

/** The same month and day in another year (February 29 becomes the 28th). */
export function dateInYear(date: string, year: number): string {
  const rest = date.slice(5) === "02-29" ? "02-28" : date.slice(5);
  return `${String(year).padStart(4, "0")}-${rest}`;
}

export function isCalendarDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** "May 28" from a calendar date. */
export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** A league's season in one year (the demo default when an admin has not set dates). */
export function leagueSeason(league: Pick<CGLeagueSeason, "seasonStart" | "seasonEnd">, year: number): { start: string; end: string } {
  return {
    start: dateInYear(league.seasonStart ?? CG_DEFAULT_SEASON.start, year),
    end: dateInYear(league.seasonEnd ?? CG_DEFAULT_SEASON.end, year),
  };
}

/** The season end a switch made today runs to: this year's, or next year's once this year's has passed. */
export function nextSeasonEnd(league: Pick<CGLeagueSeason, "seasonStart" | "seasonEnd">, today: string): string {
  const end = leagueSeason(league, dateYear(today)).end;
  return today <= end ? end : leagueSeason(league, dateYear(today) + 1).end;
}

// ---------------------------------------------------------------------------
// Where a child's 20% goes
// ---------------------------------------------------------------------------

/** The part of a child these rules read and change. */
export type CGChildShare = {
  schoolSlug: string | null;
  grade: string | null;
  /** The school choice: one of the school's activities, or "cgef" for Student only. Kept during a summer switch. */
  shareActivitySlug: string;
  summerLeagueSlug: string | null;
  summerTeamSlug: string | null;
  /** Last day of the summer switch; null when the 20% follows the school choice. */
  summerUntil: string | null;
  /** "Do this automatically every summer". */
  summerAuto: boolean;
  /** The year the family last answered the summer reminder (switched or "No thanks"). */
  summerAnsweredYear: number | null;
};

export type CGChildSharePatch = Partial<CGChildShare>;

const LEAGUE_PREFIX = "league:";

/** The value of a league option in the share choice: "league:cgyb-baseball" or "league:cgyb-baseball/majors". */
export function leagueShareKey(leagueSlug: string, teamSlug: string | null): string {
  return `${LEAGUE_PREFIX}${leagueSlug}${teamSlug ? `/${teamSlug}` : ""}`;
}

export function parseLeagueShareKey(key: string): { leagueSlug: string; teamSlug: string | null } | null {
  if (!key.startsWith(LEAGUE_PREFIX)) return null;
  const rest = key.slice(LEAGUE_PREFIX.length);
  const i = rest.indexOf("/");
  const leagueSlug = i < 0 ? rest : rest.slice(0, i);
  const teamSlug = i < 0 ? null : rest.slice(i + 1) || null;
  return leagueSlug ? { leagueSlug, teamSlug } : null;
}

/** The league a child's 20% goes to today, if any: leagues on, the league still listed, the switch not yet over. */
export function activeSummerLeague(
  child: Pick<CGChildShare, "summerLeagueSlug" | "summerTeamSlug" | "summerUntil">,
  today: string,
  settings: CGStoreSettings,
): { leagueSlug: string; teamSlug: string | null } | null {
  if (!leagueElements(settings).shareOptions) return null;
  if (!child.summerLeagueSlug || !child.summerUntil || today > child.summerUntil) return null;
  if (!settings.leagues.some((l) => l.slug === child.summerLeagueSlug)) return null;
  return { leagueSlug: child.summerLeagueSlug, teamSlug: child.summerTeamSlug };
}

/** The school choice as a log value: "cghs/football", "cgef" for Student only, "none" before a school is chosen. */
function schoolShareValue(child: Pick<CGChildShare, "schoolSlug" | "shareActivitySlug">): string {
  if (!child.schoolSlug) return "none";
  if (child.shareActivitySlug === CGEF_SLUG) return CGEF_SLUG;
  return `${child.schoolSlug}/${child.shareActivitySlug || "general"}`;
}

/** What is saved for the child, whatever the date: the league while a switch is recorded, else the school choice. */
export function storedShareValue(child: CGChildShare): string {
  return child.summerLeagueSlug && child.summerUntil
    ? leagueShareKey(child.summerLeagueSlug, child.summerTeamSlug)
    : schoolShareValue(child);
}

/** The option selected in "Direct [first name]'s 20% to" today. */
export function currentShareOption(child: CGChildShare, today: string, settings: CGStoreSettings): string {
  const league = activeSummerLeague(child, today, settings);
  return league ? leagueShareKey(league.leagueSlug, league.teamSlug) : child.shareActivitySlug || "general";
}

export const cgShareChoiceLabel = (firstName: string) => `Direct ${firstName}'s 20% to`;

// ---------------------------------------------------------------------------
// Changing the share
// ---------------------------------------------------------------------------

export type CGSummerSwitchResult =
  | { ok: true; patch: CGChildSharePatch; until: string }
  | { ok: false; reason: "leagues_off" | "league" | "team" };

/**
 * "Switch for the summer" (and choosing a league in the share choice): the 20%
 * goes to the league until its season ends, then back to the school choice,
 * which is left untouched.
 */
export function summerSwitch(
  child: CGChildShare,
  choice: { leagueSlug: string; teamSlug: string | null; auto?: boolean },
  today: string,
  settings: CGStoreSettings,
  /** The league's teams, when a team was chosen. */
  teamSlugs: readonly string[] = [],
): CGSummerSwitchResult {
  if (!leagueElements(settings).shareOptions) return { ok: false, reason: "leagues_off" };
  const league = settings.leagues.find((l) => l.slug === choice.leagueSlug);
  if (!league) return { ok: false, reason: "league" };
  if (choice.teamSlug && !teamSlugs.includes(choice.teamSlug)) return { ok: false, reason: "team" };
  const until = nextSeasonEnd(league, today);
  return {
    ok: true,
    until,
    patch: {
      summerLeagueSlug: league.slug,
      summerTeamSlug: choice.teamSlug,
      summerUntil: until,
      summerAnsweredYear: dateYear(until),
      ...(choice.auto === undefined ? {} : { summerAuto: choice.auto }),
    },
  };
}

/** The family chose a school option again: the summer switch ends now. The league is remembered only for "every summer". */
export function endSummerSwitch(child: CGChildShare): CGChildSharePatch {
  if (!child.summerUntil && !child.summerLeagueSlug) return {};
  return child.summerAuto
    ? { summerUntil: null }
    : { summerUntil: null, summerLeagueSlug: null, summerTeamSlug: null };
}

/** "No thanks" on the summer reminder: nothing changes, and the reminder is not shown again this year. */
export function summerNoThanks(today: string): CGChildSharePatch {
  return { summerAnsweredYear: dateYear(today) };
}

// ---------------------------------------------------------------------------
// The summer reminder
// ---------------------------------------------------------------------------

export function summerReminderTitle(firstName: string): string {
  return `Is ${firstName} playing in a summer youth league? You can send ${firstName}'s 20% to the league for the summer.`;
}
export const CG_SUMMER_SWITCH_LABEL = "Switch for the summer";
export const CG_SUMMER_NO_THANKS_LABEL = "No thanks";
export const CG_SUMMER_AUTO_LABEL = "Do this automatically every summer";

/**
 * Shown to the payout guardian of a verified child from the reminder date
 * until the last league season ends, once per year, while leagues are on and
 * the child has not already been switched.
 */
export function summerReminderDue(
  child: CGChildShare & { status: string; recheck?: boolean; payoutGuardian: boolean },
  today: string,
  settings: CGStoreSettings,
): boolean {
  if (!leagueElements(settings).reminder || settings.leagues.length === 0) return false;
  if (child.status !== "verified" || child.recheck === true || !child.payoutGuardian) return false;
  const year = dateYear(today);
  if (today < dateInYear(settings.summerReminderDate, year)) return false;
  const lastEnd = settings.leagues.map((l) => leagueSeason(l, year).end).sort().pop();
  if (!lastEnd || today > lastEnd) return false;
  if (child.summerAnsweredYear === year) return false;
  return activeSummerLeague(child, today, settings) === null;
}

// ---------------------------------------------------------------------------
// Automatic changes (run once a day)
// ---------------------------------------------------------------------------

/**
 * What the calendar does to one child today, if anything:
 * - the league's season has ended: back to the school choice;
 * - "every summer" is on and the league's season has started: switch again, once per year.
 */
export function automaticSummerChange(child: CGChildShare, today: string, settings: CGStoreSettings): CGChildSharePatch | null {
  if (child.summerUntil && today > child.summerUntil) return endSummerSwitch(child);
  if (child.summerUntil || !child.summerAuto || !child.summerLeagueSlug) return null;
  if (!leagueElements(settings).shareOptions) return null;
  const league = settings.leagues.find((l) => l.slug === child.summerLeagueSlug);
  if (!league) return null;
  const year = dateYear(today);
  const season = leagueSeason(league, year);
  if (today < season.start || today > season.end || child.summerAnsweredYear === year) return null;
  return { summerUntil: season.end, summerAnsweredYear: year };
}

// ---------------------------------------------------------------------------
// Change log
// ---------------------------------------------------------------------------

export type CGChangeSource = "guardian" | "automatic" | "admin";
export type CGChangeField = "school" | "grade" | "share";

export type CGChangeEntry = {
  field: CGChangeField;
  oldValue: string | null;
  newValue: string | null;
  source: CGChangeSource;
  /** The account that made the change; null for an automatic one. */
  actorUserId: string | null;
  /** Why, for an automatic change with a reason ("leagues turned off"). */
  note?: string;
};

/** One entry per thing that changed between two states of a child: school, grade, and where the 20% goes. */
export function childChangeEntries(
  before: CGChildShare,
  after: CGChildShare,
  source: CGChangeSource,
  actorUserId: string | null,
  note?: string,
): CGChangeEntry[] {
  const actor = source === "automatic" ? null : actorUserId;
  const entries: CGChangeEntry[] = [];
  const add = (field: CGChangeField, oldValue: string | null, newValue: string | null) => {
    if (oldValue !== newValue) entries.push({ field, oldValue, newValue, source, actorUserId: actor, ...(note ? { note } : {}) });
  };
  add("school", before.schoolSlug, after.schoolSlug);
  add("grade", before.grade, after.grade);
  add("share", storedShareValue(before), storedShareValue(after));
  return entries;
}

export type CGChangeNames = {
  programs: Array<{ slug: string; name: string; shortName: string; kind?: string }>;
  teams: Array<{ programSlug: string; slug: string; name: string }>;
};

/** A logged value in words: "Center Grove High School", "Grade 10", "CGHS · Football", "Majors · CGYB". */
export function changeValueLabel(field: CGChangeField, value: string | null, names: CGChangeNames): string {
  if (value === null || value === "none") return "Not set";
  if (field === "school") return names.programs.find((p) => p.slug === value)?.name ?? value;
  if (field === "grade") return value === "K" ? "Kindergarten" : `Grade ${value}`;
  if (value === CGEF_SLUG) return "Student only - Center Grove Education Foundation";
  const league = parseLeagueShareKey(value);
  const programSlug = league ? league.leagueSlug : value.slice(0, Math.max(0, value.indexOf("/")));
  const teamSlug = league ? league.teamSlug : value.slice(value.indexOf("/") + 1);
  const program = names.programs.find((p) => p.slug === programSlug);
  const team = teamSlug ? names.teams.find((t) => t.programSlug === programSlug && t.slug === teamSlug) : undefined;
  if (!program) return value;
  if (league) return team ? `${team.name} · ${program.shortName}` : program.name;
  if (teamSlug === "general") return `${program.shortName} General Fund`;
  return `${program.shortName} · ${team?.name ?? teamSlug}`;
}

/**
 * A family's logged designation in words: "Center Grove Education Foundation",
 * "CGHS General Fund", "CGHS · Band", "Center Grove Youth Baseball (CGYB)", "Majors · CGYB".
 * A designated student is never named here.
 */
export function designationValueLabel(type: string, target: string | null, names: CGChangeNames): string {
  if (type === "child") return "A student";
  if (type === "alliance" || !target || target === CGEF_SLUG) return CGEF_NAME;
  if (type === "program") {
    const program = names.programs.find((p) => p.slug === target);
    if (!program) return target;
    return program.kind === "school" ? `${program.shortName} General Fund` : program.name;
  }
  const i = target.indexOf("/");
  const program = names.programs.find((p) => p.slug === target.slice(0, Math.max(0, i)));
  if (!program) return target;
  if (program.kind === "school") return changeValueLabel("share", target, names);
  const team = names.teams.find((t) => t.programSlug === program.slug && t.slug === target.slice(i + 1));
  return `${team?.name ?? target.slice(i + 1)} · ${program.shortName}`;
}

export type CGChangeLogFilter = "all" | "families" | "children";
export const CG_CHANGE_LOG_FILTERS: Array<{ value: CGChangeLogFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "families", label: "Families" },
  { value: "children", label: "Children" },
];
/** The Change log filter from the address bar; anything unknown shows everything. */
export function changeLogFilter(value: unknown): CGChangeLogFilter {
  return value === "families" || value === "children" ? value : "all";
}

export const CG_CHANGE_SOURCE_LABEL: Record<CGChangeSource, string> = {
  guardian: "Guardian",
  automatic: "Automatic",
  admin: "Admin",
};

/** Who or what made a logged change, with its reason: "Automatic - leagues turned off". */
export function changeSourceLabel(source: string, note: string | null | undefined): string {
  const label = CG_CHANGE_SOURCE_LABEL[source as CGChangeSource] ?? source;
  return note ? `${label} - ${note}` : label;
}

export type CGLoggedChange = {
  childId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  changedAt: string;
  /** Demo accounts never count. Unknown (null) is treated as demo. */
  isDemo: boolean | null;
};

/** FanPact admins: how many children were switched to each league in a year. Counts only. */
export function leagueSwitchCounts(
  changes: CGLoggedChange[],
  leagues: Array<Pick<CGLeagueSeason, "slug" | "name">>,
  year: number,
): Array<{ slug: string; name: string; children: number }> {
  return leagues.map((league) => {
    const children = new Set<string>();
    for (const c of changes) {
      if (c.isDemo !== false || c.field !== "share" || !c.newValue) continue;
      if (dateYear(centralDate(Date.parse(c.changedAt))) !== year) continue;
      if (parseLeagueShareKey(c.newValue)?.leagueSlug === league.slug) children.add(c.childId);
    }
    return { slug: league.slug, name: league.name, children: children.size };
  });
}

export type CGSchoolMoveCount = { schoolSlug: string; movedIn: number; movedOut: number };

/**
 * School admins: how many children moved into and out of each of their schools.
 * Counts only, never a name; a child's first school is not a move.
 */
export function schoolMoveCounts(changes: CGLoggedChange[], schoolSlugs: readonly string[]): CGSchoolMoveCount[] {
  const moves = changes.filter(
    (c) => c.isDemo === false && c.field === "school" && c.oldValue !== null && c.newValue !== null && c.oldValue !== c.newValue,
  );
  return schoolSlugs.map((schoolSlug) => ({
    schoolSlug,
    movedIn: new Set(moves.filter((c) => c.newValue === schoolSlug).map((c) => c.childId)).size,
    movedOut: new Set(moves.filter((c) => c.oldValue === schoolSlug).map((c) => c.childId)).size,
  }));
}

// ---------------------------------------------------------------------------
// The school from a family code
// ---------------------------------------------------------------------------

/**
 * A child linked with a family code starts at the school the code was for. It
 * is shown as "from your family code" while the child is still at that school.
 * The payout guardian can change it any time, like any other school.
 */
export function schoolFromCode(child: {
  verifiedVia: string | null;
  schoolSlug: string | null;
  codeSchoolSlug: string | null;
}): boolean {
  return child.verifiedVia === "claim_code" && !!child.schoolSlug && child.schoolSlug === child.codeSchoolSlug;
}

export const schoolFromCodeLabel = (schoolName: string) => `${schoolName} - from your family code`;

// ---------------------------------------------------------------------------
// Summer leagues switched off: choices that point to a league move to the default
// ---------------------------------------------------------------------------

/** The reason logged with each move: "automatic - leagues turned off". */
export const CG_LEAGUES_OFF_NOTE = "leagues turned off";

/** The one-time dashboard notice. */
export const leaguesOffNotice = (newChoice: string) =>
  `Summer leagues are no longer on this storefront, so we've moved your choice to ${newChoice}. You can change it any time.`;

/** The small notice for a signed-out visitor whose browser held a league choice. */
export const CG_LEAGUES_OFF_BROWSER_NOTICE =
  "Summer leagues are no longer on this storefront, so we've switched your choice to the Center Grove Education Foundation.";

/** Does a family's saved designation point to a league or a league team? */
export function designationPointsToLeague(
  choice: { type: string; targetId: string | null },
  leagueSlugs: readonly string[],
): boolean {
  if (!choice.targetId) return false;
  if (choice.type === "program") return leagueSlugs.includes(choice.targetId);
  if (choice.type !== "team") return false;
  const i = choice.targetId.indexOf("/");
  return i > 0 && leagueSlugs.includes(choice.targetId.slice(0, i));
}

const GENERAL_FUND_SLUG = "general";

/**
 * What switching leagues off does to one child, if anything.
 * - The 20% points to a league today: it returns to the school choice saved before the switch (for example Band),
 *   or to the school's General Fund when no school choice is saved (`moved`, which the family is told about).
 * - A league is only remembered (a finished switch, or "every summer"): it is forgotten; the 20% already follows the school choice.
 */
export function leaguesOffChildChange(child: CGChildShare, today: string): { patch: CGChildSharePatch; moved: boolean } | null {
  if (!child.summerLeagueSlug && !child.summerUntil && !child.summerAuto) return null;
  const clear: CGChildSharePatch = { summerLeagueSlug: null, summerTeamSlug: null, summerUntil: null, summerAuto: false };
  const pointing = !!child.summerLeagueSlug && !!child.summerUntil && today <= child.summerUntil;
  if (!pointing) return { moved: false, patch: clear };
  return { moved: true, patch: child.shareActivitySlug ? clear : { ...clear, shareActivitySlug: GENERAL_FUND_SLUG } };
}

export type CGLeaguesOffStore = {
  /** Every family's saved designation. */
  designations(): Promise<Array<{ userId: string; type: string; targetId: string | null }>>;
  /** Moves one designation to the default (the foundation) and logs it; false when the family changed it meanwhile. */
  moveDesignation(userId: string, old: { type: string; targetId: string }, note: string): Promise<boolean>;
  /** Children with a summer league recorded. */
  children(): Promise<Array<CGChildShare & { id: string }>>;
  apply(childId: string, patch: CGChildSharePatch, log: CGChangeEntry[]): Promise<void>;
};

/**
 * Run when "Summer youth leagues on this storefront" is switched off. Safe to
 * run again: a second run finds nothing left to move. Orders are never touched.
 */
export async function runLeaguesOff(
  store: CGLeaguesOffStore,
  today: string,
  leagueSlugs: readonly string[],
): Promise<{ designations: number; children: number }> {
  let designations = 0;
  let children = 0;
  for (const d of await store.designations()) {
    if (!d.targetId || !designationPointsToLeague(d, leagueSlugs)) continue;
    if (await store.moveDesignation(d.userId, { type: d.type, targetId: d.targetId }, CG_LEAGUES_OFF_NOTE)) designations += 1;
  }
  for (const child of await store.children()) {
    const change = leaguesOffChildChange(child, today);
    if (!change) continue;
    const after = { ...child, ...change.patch };
    await store.apply(
      child.id,
      change.patch,
      childChangeEntries(child, after, "automatic", null, change.moved ? CG_LEAGUES_OFF_NOTE : undefined),
    );
    if (change.moved) children += 1;
  }
  return { designations, children };
}

// ---------------------------------------------------------------------------
// The daily run
// ---------------------------------------------------------------------------

export type CGSummerRunStore = {
  /** Children with a summer switch recorded or "every summer" on. */
  children(): Promise<Array<CGChildShare & { id: string }>>;
  /** Saves the change together with its log entries. */
  apply(childId: string, patch: CGChildSharePatch, log: CGChangeEntry[]): Promise<void>;
};

/** Applies today's automatic changes: switch-backs after a season ends, and the yearly switch on a season's first day. */
export async function runAutomaticSummerChanges(
  store: CGSummerRunStore,
  today: string,
  settings: CGStoreSettings,
): Promise<{ switchedBack: number; switched: number }> {
  let switchedBack = 0;
  let switched = 0;
  for (const child of await store.children()) {
    const patch = automaticSummerChange(child, today, settings);
    if (!patch) continue;
    const after = { ...child, ...patch };
    await store.apply(child.id, patch, childChangeEntries(child, after, "automatic", null));
    if (after.summerUntil) switched += 1;
    else switchedBack += 1;
  }
  return { switchedBack, switched };
}

/** The league a child's 20% goes to today, in words ("Majors · CGYB" when the team's name is known); null outside a summer switch. */
export function summerLeagueName(
  child: Pick<CGChildShare, "summerLeagueSlug" | "summerTeamSlug" | "summerUntil">,
  today: string,
  settings: CGStoreSettings,
  teams: Array<{ programSlug: string; slug: string; name: string }> = [],
): string | null {
  const active = activeSummerLeague(child, today, settings);
  const league = active ? settings.leagues.find((l) => l.slug === active.leagueSlug) : undefined;
  if (!active || !league) return null;
  const team = active.teamSlug ? teams.find((t) => t.programSlug === league.slug && t.slug === active.teamSlug) : undefined;
  return team ? `${team.name} · ${league.shortName}` : league.name;
}

/** A child with no summer switch: what every new child starts with. */
export const CG_NO_SUMMER = {
  summerLeagueSlug: null,
  summerTeamSlug: null,
  summerUntil: null,
  summerAuto: false,
  summerAnsweredYear: null,
} as const;
