import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cgSetChildSchool } from "@/lib/cg-account.functions";
import { catalogSchools, programTeams, type CGCatalog } from "@/lib/cg-account-queries";
import type { CGChildDTO } from "@/lib/cg-account-shared";
import { CGEF_NAME } from "@/lib/cg-account-shared";
import {
  CG_GENERAL_SLUG,
  CG_STUDENT_ONLY_LABEL,
  CG_STUDENT_ONLY_SLUG,
  gradeLabel,
  gradesForLevel,
} from "@/lib/cg-schools";
import { catalogLeagues } from "@/lib/cg-account-queries";
import { useCGSettings } from "@/lib/cg-settings";
import {
  cgShareChoiceLabel,
  currentShareOption,
  dayLabel,
  leagueShareKey,
  nextSeasonEnd,
  parseLeagueShareKey,
  schoolFromCode,
  schoolFromCodeLabel,
} from "@/lib/cg-summer";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";

export const cgSelectClass =
  "w-full rounded-md border border-border bg-[var(--surface)] px-3 py-2 text-sm outline-hidden focus:border-[var(--brand-accent)]";

const REASON: Record<string, string> = {
  not_found: "We couldn't find that child on your account.",
  school: "Choose one of the Center Grove schools.",
  grade: "Choose a grade that school teaches.",
  activity: "That activity isn't available at this school. Please pick another.",
  leagues_off: "Summer youth leagues aren't available right now. Please pick another option.",
  league: "That league isn't available. Please pick another option.",
  team: "That team isn't available. Please pick another option.",
};

/**
 * A child's school (required), grade, activities (display only) and
 * "Direct [first name]'s 20% to". Saving also confirms school and grade.
 * A school that came from a family code is shown as "from your family code",
 * with "Change school" next to it: the payout guardian can change it any time.
 */
export function CGChildSchoolForm({
  catalog,
  child,
  submitLabel = "Save school",
  onSaved,
  onCancel,
}: {
  catalog: CGCatalog;
  child: CGChildDTO;
  submitLabel?: string;
  onSaved: (child: CGChildDTO) => void;
  onCancel?: () => void;
}) {
  const queryClient = useQueryClient();
  const save = useServerFn(cgSetChildSchool);
  const schools = catalogSchools(catalog);
  const [schoolSlug, setSchoolSlug] = useState(child.schoolSlug ?? "");
  const [grade, setGrade] = useState(child.grade ?? "");
  const [activities, setActivities] = useState<string[]>(child.activities);
  const { settings, show, today } = useCGSettings();
  const [share, setShare] = useState(() => currentShareOption(child, today, settings));
  // From a family code: shown, not asked for, until the guardian chooses "Change school".
  const [changing, setChanging] = useState(false);
  const locked = !changing && schoolFromCode(child) && schoolSlug === child.codeSchoolSlug;
  const leagues = show.shareOptions ? catalogLeagues(catalog).filter((l) => settings.leagues.some((x) => x.slug === l.slug)) : [];
  const shareLeague = parseLeagueShareKey(share);
  const shareSeason = shareLeague ? settings.leagues.find((l) => l.slug === shareLeague.leagueSlug) : undefined;
  const [error, setError] = useState<string | null>(null);
  const id = `cg-school-${child.id}`;

  const school = schools.find((s) => s.slug === schoolSlug);
  const grades = gradesForLevel(school?.level ?? null);
  const own = school ? programTeams(catalog, school.slug) : [];
  const optional = own.filter((a) => a.slug !== CG_GENERAL_SLUG);

  const pickSchool = (slug: string) => {
    setSchoolSlug(slug);
    const next = schools.find((s) => s.slug === slug);
    // A grade or activity from another school no longer applies.
    if (!gradesForLevel(next?.level ?? null).some((g) => g === grade)) setGrade("");
    setActivities([]);
    setShare(CG_GENERAL_SLUG);
    setError(null);
  };

  const mutation = useMutation({
    mutationFn: () =>
      save({ data: { childId: child.id, schoolSlug, grade, activities, shareActivitySlug: share } }),
    onMutate: () => setError(null),
    onError: (e) => setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) {
        setError(REASON[result.reason] ?? "Please check your choices and try again.");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
      onSaved(result.child);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!schoolSlug) return setError("Choose your child's school.");
    if (!grade) return setError("Choose your child's grade.");
    mutation.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="cg-child-school-form">
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-school`}>School</Label>
          {locked && school ? (
            <div className="flex flex-wrap items-center gap-2">
              <p
                id={`${id}-school`}
                className="min-w-0 flex-1 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
                data-testid="cg-school-from-code"
              >
                {schoolFromCodeLabel(school.name)}
              </p>
              <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setChanging(true)}>
                Change school
              </Button>
            </div>
          ) : (
          <select id={`${id}-school`} value={schoolSlug} onChange={(e) => pickSchool(e.target.value)} className={cgSelectClass} required>
            <option value="" disabled>
              Choose a school
            </option>
            {schools.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-grade`}>Grade</Label>
          <select id={`${id}-grade`} value={grade} onChange={(e) => setGrade(e.target.value)} className={cgSelectClass} required>
            <option value="" disabled>
              Choose a grade
            </option>
            {grades.map((g) => (
              <option key={g} value={g}>
                {gradeLabel(g)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {school && optional.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Activities (optional)</legend>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {optional.map((a) => (
              <label key={a.slug} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={activities.includes(a.slug)}
                  onChange={(e) =>
                    setActivities((list) => (e.target.checked ? [...list, a.slug] : list.filter((x) => x !== a.slug)))
                  }
                />
                {a.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {school ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-share`}>{cgShareChoiceLabel(child.firstName)}</Label>
          <select id={`${id}-share`} value={share} onChange={(e) => setShare(e.target.value)} className={cgSelectClass}>
            <optgroup label={school.name}>
              {own.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name}
                </option>
              ))}
            </optgroup>
            <option value={CG_STUDENT_ONLY_SLUG}>{CG_STUDENT_ONLY_LABEL}</option>
            {leagues.map((l) => (
              <optgroup key={l.slug} label={`Summer league: ${l.name}`}>
                <option value={leagueShareKey(l.slug, null)}>{l.shortName} (whole league)</option>
                {programTeams(catalog, l.slug).map((t) => (
                  <option key={t.slug} value={leagueShareKey(l.slug, t.slug)}>
                    {t.name} · {l.shortName}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            {shareSeason
              ? `When you support ${child.firstName}, 20% of each contribution goes to this league until ${dayLabel(nextSeasonEnd(shareSeason, today))}, then back to ${child.firstName}'s school choice.`
              : share === CG_STUDENT_ONLY_SLUG
                ? `For students not in an extracurricular: when you support ${child.firstName}, 20% of each contribution goes to the ${CGEF_NAME}.`
                : `When you support ${child.firstName}, 20% of each contribution goes to ${school.name}, credited to this choice.`}{" "}
            You can change this any time.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending} style={cgButtonStyle}>
          {mutation.isPending ? "Saving…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
