import { useCGSettings } from "@/lib/cg-settings";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cgDesignationFromChoice } from "@/lib/cg-designation";
import {
  catalogLeagues,
  catalogSchools,
  programTeams,
  type CGCatalog,
} from "@/lib/cg-account-queries";
import {
  CGEF_NAME,
  CGEF_SLUG,
  splitTeamKey,
  teamKey,
  type CGChildDTO,
  type CGDesignationDTO,
  cgChildCanEarn,
  type CGDesignationType,
} from "@/lib/cg-account-shared";
import { CG_GENERAL_SLUG } from "@/lib/cg-schools";
import { cgGeneralFundName } from "@/data/center-grove-schools";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";
import { cgSelectClass } from "./CGChildSchoolForm";
import { CGStudentPicker } from "./CGStudents";
import { useCGDesignation } from "@/lib/cg-designation-hooks";

/** What the guardian sees; a school or league is saved as a program, an activity or team as a team. */
type Choice = "cgef" | "school" | "league" | "child" | "student";

const OPTIONS: Array<{ type: Choice; label: string; hint: string }> = [
  { type: "cgef", label: CGEF_NAME, hint: "Supports all Center Grove students" },
  { type: "school", label: "A school", hint: "One of the 9 Center Grove schools, or one of its activities" },
  { type: "league", label: "A summer youth league", hint: "Baseball, Softball, Aquatics and more, or one of their teams" },
  { type: "child", label: "My child", hint: "80% to you, 20% to your child's school" },
  { type: "student", label: "A student (I'm family or a friend)", hint: "Find a student by name, or enter a family code" },
];

/** "Who are you supporting?" — saved to the guardian's account. */
export function CGDesignationForm({
  catalog,
  children,
  current,
  submitLabel = "Save",
  onSaved,
  onChooseNewChild,
  celebrate = false,
  returnTo,
}: {
  catalog: CGCatalog;
  children: CGChildDTO[];
  current: CGDesignationDTO | null;
  submitLabel?: string;
  onSaved: (type: CGDesignationType | "student") => void;
  /** When set, "My child" with no children yet hands over to the add-child step. */
  onChooseNewChild?: () => void;
  /** The end of registration: saving always shows the thank-you panel. */
  celebrate?: boolean;
  /** Where the panel's "Start shopping" leads when the visitor was headed somewhere. */
  returnTo?: string;
}) {
  const leaguesOn = useCGSettings().show.designationOption;
  const eligible = children.filter(cgChildCanEarn);
  const schools = catalogSchools(catalog);
  const leagues = catalogLeagues(catalog);

  // Work out which option the saved designation belongs to.
  const parts = current?.type === "team" && current.targetId ? splitTeamKey(current.targetId) : null;
  const currentProgram = current?.type === "program" ? current.targetId : (parts?.programSlug ?? null);
  const currentKind = catalog.programs.find((p) => p.slug === currentProgram)?.kind ?? null;
  const ownChild = current?.type === "child" && children.some((c) => c.id === current.targetId);
  const initial: Choice =
    current?.type === "child"
      ? ownChild
        ? "child"
        : "student"
      : currentKind === "school"
        ? "school"
        : currentKind === "league" && leaguesOn
          ? "league"
          : "cgef";
  // A student goes through the one-designation hook: account and everyday shopping together.
  const { set: designate, pending: designating } = useCGDesignation();

  const [type, setType] = useState<Choice>(initial);
  const [school, setSchool] = useState(currentKind === "school" ? (currentProgram ?? "") : (schools[0]?.slug ?? ""));
  const [activity, setActivity] = useState(currentKind === "school" ? (parts?.teamSlug ?? "") : "");
  const [league, setLeague] = useState(currentKind === "league" ? (currentProgram ?? "") : (leagues[0]?.slug ?? ""));
  const [team, setTeam] = useState(currentKind === "league" ? (parts?.teamSlug ?? "") : "");
  const [child, setChild] = useState(
    ownChild ? (current?.targetId ?? "") : (eligible[0]?.id ?? ""),
  );
  const [error, setError] = useState<string | null>(null);

  // Every choice goes through the one-designation hook: account, everyday shopping and the thank-you together.
  const mutation = {
    isPending: designating,
    mutate: (input: { type: CGDesignationType; targetId: string | null }) => {
      setError(null);
      const designation = cgDesignationFromChoice(
        input,
        eligible.map((c) => ({ id: c.id, firstName: c.firstName, status: c.status })),
      );
      if (designation.kind === "general" && input.type !== "alliance") {
        setError("That choice isn't available. Please pick another.");
        return;
      }
      void designate(designation, { ...(celebrate ? { celebrate: true } : {}), ...(returnTo ? { returnTo } : {}) }).then(
        (saved) => {
          if (saved) onSaved(input.type);
          else setError("We couldn't save your choice. Please try again.");
        },
      );
    },
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (type === "cgef") return mutation.mutate({ type: "program", targetId: CGEF_SLUG });
    if (type === "student") return setError("Find a student or enter a family code first.");
    if (type === "school" || type === "league") {
      const program = type === "school" ? school : league;
      const sub = type === "school" ? activity : team;
      if (!program) return setError(type === "school" ? "Choose a school." : "Choose a league.");
      return mutation.mutate(sub ? { type: "team", targetId: teamKey(program, sub) } : { type: "program", targetId: program });
    }
    if (eligible.length === 0) {
      if (onChooseNewChild) return onChooseNewChild();
      return setError("Add your child first, then choose them here.");
    }
    if (!child) return setError("Choose a child.");
    return mutation.mutate({ type: "child", targetId: child });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      <fieldset className="space-y-2">
        <legend className="sr-only">Who are you supporting?</legend>
        {OPTIONS.filter((o) => o.type !== "league" || leaguesOn).map((o) => {
          const active = type === o.type;
          return (
            <div
              key={o.type}
              className="rounded-xl border p-3"
              style={{ borderColor: active ? "var(--brand-accent)" : "var(--border)" }}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="cg-designation-type"
                  value={o.type}
                  checked={active}
                  onChange={() => {
                    setType(o.type);
                    setError(null);
                  }}
                  className="mt-1"
                />
                <span>
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-muted-foreground">{o.hint}</span>
                </span>
              </label>
              {active && o.type === "school" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <select
                    aria-label="School"
                    value={school}
                    onChange={(e) => {
                      setSchool(e.target.value);
                      setActivity("");
                    }}
                    className={cgSelectClass}
                  >
                    {schools.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select aria-label="School activity" value={activity} onChange={(e) => setActivity(e.target.value)} className={cgSelectClass}>
                    <option value="">{cgGeneralFundName(school)}</option>
                    {programTeams(catalog, school)
                      .filter((t) => t.slug !== CG_GENERAL_SLUG)
                      .map((t) => (
                        <option key={t.slug} value={t.slug}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              {active && o.type === "league" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <select
                    aria-label="League"
                    value={league}
                    onChange={(e) => {
                      setLeague(e.target.value);
                      setTeam("");
                    }}
                    className={cgSelectClass}
                  >
                    {leagues.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select aria-label="League team" value={team} onChange={(e) => setTeam(e.target.value)} className={cgSelectClass}>
                    <option value="">The whole league</option>
                    {programTeams(catalog, league).map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name}
                        {t.ageGroup ? ` (${t.ageGroup})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {active && o.type === "child" && eligible.length > 0 && (
                <select
                  aria-label="Child"
                  value={child}
                  onChange={(e) => setChild(e.target.value)}
                  className={`${cgSelectClass} mt-3`}
                >
                  {eligible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </option>
                  ))}
                </select>
              )}
              {active && o.type === "student" && (
                <div className="mt-3">
                  <CGStudentPicker
                    onPick={(d) =>
                      void designate(d, { ...(celebrate ? { celebrate: true } : {}), ...(returnTo ? { returnTo } : {}) }).then((saved) => {
                        if (saved) onSaved("student");
                      })
                    }
                  />
                </div>
              )}
              {active && o.type === "child" && eligible.length === 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {onChooseNewChild
                    ? "Next, we'll ask for your child's name."
                    : "Add your child below first, then come back and choose them."}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      {type === "student" ? null : (
        <Button type="submit" disabled={mutation.isPending || designating} style={cgButtonStyle}>
          {mutation.isPending ? "Saving…" : submitLabel}
        </Button>
      )}
    </form>
  );
}
