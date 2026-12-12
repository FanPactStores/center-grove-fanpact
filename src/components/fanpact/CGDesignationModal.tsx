import { useCGSettings } from "@/lib/cg-settings";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { GraduationCap, Search, X, Users } from "lucide-react";
import type { StoreId } from "@/data/stores";
import { CG_ORGS, type CGOrg, type CGTeam } from "@/data/center-grove-orgs";
import { CG_SCHOOLS, type CGSchool } from "@/data/center-grove-schools";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { cgMeQuery } from "@/lib/cg-account-queries";
import { useCGSession } from "@/lib/cg-auth";
import { CGEF_NAME, CGEF_TAGLINE } from "@/lib/cg-account-shared";
import {
  CG_CGEF_DESIGNATION,
  CG_GENERAL_DESIGNATION,
  cgActivityDesignation,
  cgChildDesignation,
  cgChildSupportLabel,
  cgTeamDesignation,
} from "@/lib/cg-designation";
import type { Designation } from "@/lib/designation";

export { cgTeamDesignation };
import { Button } from "@/components/ui/button";
import { SuppressCheckbox } from "./SuppressCheckbox";
import { FanPactLogo } from "@/components/fanpact/FanPactLogo";
import { CGStudentPicker } from "./CGStudents";

/**
 * Center Grove-only designation picker: "Schools" (each school lists its General
 * Fund, its activities and the Center Grove Education Foundation), "Summer
 * Youth Leagues" and "Find a student". No list of people is ever shown: a
 * student appears only as "Alex T.", to their own family, to someone who typed
 * their exact full name (with the guardian's consent) or who holds the family's code.
 */
export function CGDesignationModal({
  open,
  onClose,
  onConfirm,
  title = "Choose your designation",
  suppressCheckbox,
}: {
  open: boolean;
  /** Accepted so this is a drop-in for DesignationModal; always Center Grove. */
  storeId?: StoreId;
  onClose: () => void;
  onConfirm: (d: Designation) => void;
  title?: string;
  suppressCheckbox?: { checked: boolean; onChange: (v: boolean) => void };
}) {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<"schools" | "leagues" | "students">("schools");
  const [tab, setTab] = useState<string>(CG_ORGS[0]?.slug ?? "");
  const [schoolTab, setSchoolTab] = useState<string>(CG_SCHOOLS[0]?.slug ?? "");
  const [selected, setSelected] = useState<Designation | null>(null);
  // A signed-in family's own verified children lead the list; nobody else's ever appear.
  const { session } = useCGSession();
  const meQuery = useQuery({ ...cgMeQuery, enabled: open && session !== null });

  const leaguesOn = useCGSettings().show.dialogTab;

  if (!open) return null;

  const verifiedChildren = session ? (meQuery.data?.children ?? []).filter((c) => c.status === "verified") : [];
  const general = CG_GENERAL_DESIGNATION;
  const q = query.trim().toLowerCase();
  const searchResults = q && leaguesOn ? searchCGTeams(q) : [];
  const schoolResults = q ? searchCGActivities(q) : [];
  const matches = searchResults.length + schoolResults.length;
  const activeOrg = CG_ORGS.find((o) => o.slug === tab) ?? CG_ORGS[0];
  const activeSchool = CG_SCHOOLS.find((s) => s.slug === schoolTab) ?? CG_SCHOOLS[0];

  const activityRow = (school: CGSchool, activity: CGSchool["activities"][number], showSchool: boolean) => {
    const d = cgActivityDesignation(school, activity);
    const isActive = selected?.code === d.code;
    return (
      <li
        key={d.code}
        className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm ${
          isActive ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/10" : "border-border"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <GraduationCap className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">
              {activity.name}
            </span>
            {showSchool && <span className="block truncate text-xs text-muted-foreground">{school.name}</span>}
          </span>
        </span>
        <button
          onClick={() => setSelected(d)}
          className="shrink-0 rounded border border-border bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold hover:bg-muted"
        >
          Designate
        </button>
      </li>
    );
  };

  const chip = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
      active ? "bg-[var(--brand-accent)] text-white" : "text-muted-foreground hover:bg-muted"
    }`;

  const close = () => {
    setQuery("");
    setSelected(null);
    onClose();
  };

  const confirm = (d: Designation) => {
    onConfirm(d);
    setQuery("");
    setSelected(null);
  };

  const row = (org: CGOrg, team: CGTeam, showOrg: boolean) => {
    const d = cgTeamDesignation(org, team);
    const isActive = selected?.code === d.code;
    return (
      <li
        key={d.code}
        className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm ${
          isActive ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/10" : "border-border"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{d.name}</span>
            {showOrg && (
              <span className="block truncate text-xs text-muted-foreground">{org.name}</span>
            )}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] text-muted-foreground">
            {team.playerCount} player{team.playerCount === 1 ? "" : "s"}
          </span>
          <button
            onClick={() => setSelected(d)}
            className="rounded border border-border bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold hover:bg-muted"
          >
            Designate team
          </button>
        </span>
      </li>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={close}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-[var(--surface)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex flex-1 items-start gap-3">
            <FanPactLogo variant="horizontal" height={32} />
            <div>
              <h2 className="font-display text-xl tracking-tight">{title}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Your contribution will be tagged to this designee on every purchase.
              </p>
            </div>
          </div>
          <button
            aria-label="Close"
            onClick={close}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-border bg-muted/30 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={leaguesOn ? "Search a school, activity, league or team..." : "Search a school or activity..."}
              className="w-full rounded-md border border-border bg-[var(--surface)] py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--brand-accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {q ? (
            <div className="p-3">
              <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {matches} match{matches === 1 ? "" : "es"}
              </div>
              {matches === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                  {leaguesOn ? "No schools, activities, leagues or teams found." : "No schools or activities found."} Try a different name.
                </p>
              ) : (
                <ul className="space-y-2">
                  {schoolResults.map(({ school, activity }) => activityRow(school, activity, true))}
                  {searchResults.map(({ org, team }) => row(org, team, true))}
                </ul>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col">
              {verifiedChildren.length > 0 ? (
                <ul className="shrink-0 space-y-2 border-b border-border p-3" data-testid="cg-designate-children">
                  {verifiedChildren.map((child) => {
                    const d = cgChildDesignation(child);
                    const isActive = selected?.code === d.code;
                    return (
                      <li key={child.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(d)}
                          aria-pressed={isActive}
                          className={`flex w-full items-center gap-2 rounded-md border px-3 py-2.5 text-left text-sm font-semibold hover:bg-muted ${
                            isActive ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/10" : "border-border"
                          }`}
                        >
                          <Heart className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--brand-accent)" }} />
                          <span className="min-w-0">{cgChildSupportLabel(child.firstName)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <div
                role="tablist"
                aria-label="Designation type"
                className={`grid shrink-0 border-b border-border ${leaguesOn ? "grid-cols-3" : "grid-cols-2"}`}
              >
                {(
                  [
                    ["schools", "Schools"],
                    ["leagues", "Summer Youth Leagues"],
                    ["students", "Find a student"],
                  ] as const
                )
                  .filter(([id]) => id !== "leagues" || leaguesOn)
                  .map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={section === id}
                    onClick={() => setSection(id)}
                    className="border-b-2 px-2 py-2.5 text-xs font-semibold transition-colors sm:text-sm"
                    style={
                      section === id
                        ? { borderColor: "var(--brand-accent)", color: "var(--ink)" }
                        : { borderColor: "transparent", color: "var(--muted-foreground)" }
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {section === "schools" || (section === "leagues" && !leaguesOn) ? (
                <>
                  <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-muted/20 px-3 py-2">
                    {CG_SCHOOLS.map((s) => (
                      <button key={s.slug} onClick={() => setSchoolTab(s.slug)} className={chip(schoolTab === s.slug)}>
                        {s.shortName}
                      </button>
                    ))}
                  </div>
                  <ul className="space-y-2 p-3">
                    {activeSchool?.activities.map((a) => activityRow(activeSchool, a, false))}
                    <li
                      className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm ${
                        selected?.code === CG_CGEF_DESIGNATION.code
                          ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/10"
                          : "border-border"
                      }`}
                      data-testid="cg-designate-cgef"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold">{CGEF_NAME}</span>
                        <span className="text-muted-foreground"> - {CGEF_TAGLINE}</span>
                      </span>
                      <button
                        onClick={() => setSelected(CG_CGEF_DESIGNATION)}
                        className="shrink-0 rounded border border-border bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold hover:bg-muted"
                      >
                        Designate
                      </button>
                    </li>
                  </ul>
                </>
              ) : section === "students" ? (
                <div className="p-4">
                  <CGStudentPicker onPick={setSelected} />
                </div>
              ) : (
                <>
                  <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-muted/20 px-3 py-2">
                    {CG_ORGS.map((o) => (
                      <button key={o.slug} onClick={() => setTab(o.slug)} className={chip(tab === o.slug)}>
                        {o.shortName}
                      </button>
                    ))}
                  </div>
                  <ul className="space-y-2 p-3">{activeOrg?.teams.map((t) => row(activeOrg, t, false))}</ul>
                </>
              )}
            </div>
          )}
          <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
            Supporting your own child?{" "}
            <Link
              to="/center-grove/account"
              onClick={close}
              className="font-semibold text-foreground underline"
            >
              Sign in and add them from your dashboard.
            </Link>
          </p>
        </div>

        <div className="border-t border-border bg-muted/20 px-5 py-3">
          <button
            onClick={() => confirm(general)}
            className="block w-full rounded-md border border-dashed border-border bg-[var(--surface)] px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-[var(--brand-accent)] hover:text-foreground"
          >
            Skip - contribute to the{" "}
            <span className="font-semibold text-foreground">
              {general.name}
            </span>{" "}
            instead
          </button>
        </div>

        {suppressCheckbox && (
          <div className="border-t border-border bg-muted/20 px-5 py-2">
            <SuppressCheckbox
              checked={suppressCheckbox.checked}
              onCheckedChange={suppressCheckbox.onChange}
              id="fp-suppress-picker"
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border bg-[var(--surface)] px-5 py-3">
          <div className="min-w-0 text-xs">
            {selected ? (
              <>
                <div className="text-muted-foreground">Selected</div>
                <div className="truncate font-semibold">{selected.name}</div>
              </>
            ) : (
              <div className="text-muted-foreground">Pick a fund, activity, team or student</div>
            )}
          </div>
          <Button
            disabled={!selected}
            onClick={() => selected && confirm(selected)}
            style={{
              background: "var(--brand)",
              color: "var(--brand-foreground)",
            }}
          >
            {selected ? `Designate to ${truncate(selected.name, 22)}` : "Designate"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Search matches organization and team names only. */
export function searchCGTeams(query: string): Array<{ org: CGOrg; team: CGTeam }> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: Array<{ org: CGOrg; team: CGTeam }> = [];
  for (const org of CG_ORGS) {
    const orgHit =
      org.name.toLowerCase().includes(q) || org.shortName.toLowerCase().includes(q);
    for (const team of org.teams) {
      if (orgHit || team.name.toLowerCase().includes(q)) out.push({ org, team });
    }
  }
  return out;
}

/** Search matches school and activity names only. */
export function searchCGActivities(query: string): Array<{ school: CGSchool; activity: CGSchool["activities"][number] }> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: Array<{ school: CGSchool; activity: CGSchool["activities"][number] }> = [];
  for (const school of CG_SCHOOLS) {
    const schoolHit = school.name.toLowerCase().includes(q) || school.shortName.toLowerCase().includes(q);
    for (const activity of school.activities) {
      if (schoolHit || activity.name.toLowerCase().includes(q)) out.push({ school, activity });
    }
  }
  return out;
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
