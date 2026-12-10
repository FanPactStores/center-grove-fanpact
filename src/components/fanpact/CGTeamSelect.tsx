import type { CGCatalog } from "@/lib/cg-account-queries";
import { teamKey } from "@/lib/cg-account-shared";

export const cgSelectClass =
  "w-full rounded-md border border-border bg-[var(--surface)] px-3 py-2 text-sm outline-hidden focus:border-[var(--brand-accent)]";

/** One team per child: pick a team from the active programs, or "Student only". */
export function CGTeamSelect({
  id,
  catalog,
  value,
  onChange,
  includeStudentOnly = true,
}: {
  id: string;
  catalog: CGCatalog;
  /** "program-slug/team-slug", or "" for Student only. */
  value: string;
  onChange: (value: string) => void;
  includeStudentOnly?: boolean;
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cgSelectClass}>
      {includeStudentOnly ? (
        <option value="">Student only (no team)</option>
      ) : (
        <option value="" disabled>
          Choose a team
        </option>
      )}
      {catalog.programs.map((p) => (
        <optgroup key={p.slug} label={p.name}>
          {catalog.teams
            .filter((t) => t.programSlug === p.slug)
            .map((t) => (
              <option key={t.slug} value={teamKey(p.slug, t.slug)}>
                {t.name}
                {t.ageGroup ? ` (${t.ageGroup})` : ""}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
