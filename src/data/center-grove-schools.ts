/**
 * Center Grove schools and their activities (no people, ever).
 *
 * Schools and summer youth leagues share one structure in the database:
 * a school is a `cg_programs` row of kind "school" and its activities are its
 * `cg_teams` rows with a category. This file is the public copy of those rows
 * (the tables are readable by signed-in families only); the migration that
 * seeded them was generated from it, so keep the two in step.
 *
 *   school    -> CGCA-{SCHOOL}
 *   activity  -> CGCA-{SCHOOL}-{ACTIVITY}
 */

export type CGSchoolLevel = "elementary" | "middle" | "high";
export type CGActivityCategory = "athletics" | "performing_arts" | "club" | "class" | "general";

export type CGActivity = {
  slug: string;
  name: string;
  category: CGActivityCategory;
  designationCode: string;
};

export type CGSchool = {
  slug: string;
  name: string;
  shortName: string;
  level: CGSchoolLevel;
  /** Who a remittance is made out to. */
  payeeName: string;
  designationCode: string;
  activities: CGActivity[];
};

export const CG_SCHOOL_LEVEL_LABEL: Record<CGSchoolLevel, string> = {
  elementary: "Elementary school",
  middle: "Middle school",
  high: "High school",
};

/** The order categories show in on a school page. */
export const CG_ACTIVITY_CATEGORIES: CGActivityCategory[] = ["general", "athletics", "performing_arts", "club", "class"];

export const CG_ACTIVITY_CATEGORY_LABEL: Record<CGActivityCategory, string> = {
  general: "General Fund",
  athletics: "Athletics",
  performing_arts: "Performing Arts",
  club: "Clubs & Activities",
  class: "Classes",
};

export const CG_GENERAL_ACTIVITY = "general";

/** A school's General activity is shown as its General Fund: "CGHS General Fund". The slug stays "general". */
export const cgGeneralFundName = (schoolSlug: string) => `${schoolSlug.toUpperCase()} General Fund`;

/** The name to show for a school activity, whatever name was stored with it. */
export const cgActivityDisplayName = (schoolSlug: string, activitySlug: string, storedName: string) =>
  activitySlug === CG_GENERAL_ACTIVITY ? cgGeneralFundName(schoolSlug) : storedName;

type Seed = [name: string, category: CGActivityCategory];

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const GENERAL: Seed = ["General", "general"];
const ELEMENTARY: Seed[] = [GENERAL, ["Student Activities", "club"]];
const MIDDLE: Seed[] = [GENERAL, ["Athletics", "athletics"], ["Band", "performing_arts"], ["Choir", "performing_arts"], ["Clubs", "club"]];
const HIGH: Seed[] = [
  GENERAL,
  ["Athletics - General", "athletics"],
  ["Football", "athletics"],
  ["Boys Basketball", "athletics"],
  ["Girls Basketball", "athletics"],
  ["Baseball", "athletics"],
  ["Softball", "athletics"],
  ["Soccer", "athletics"],
  ["Swimming", "athletics"],
  ["Track & Field", "athletics"],
  ["Band", "performing_arts"],
  ["Choir", "performing_arts"],
  ["Orchestra", "performing_arts"],
  ["Theatre", "performing_arts"],
  ["Robotics", "club"],
  ["Student Council", "club"],
  ["Class of 2027", "class"],
];

const school = (slug: string, name: string, shortName: string, level: CGSchoolLevel, seeds: Seed[]): CGSchool => {
  const code = `CGCA-${slug.toUpperCase()}`;
  return {
    slug,
    name,
    shortName,
    level,
    payeeName: `${name} Extracurricular Account`,
    designationCode: code,
    activities: seeds.map(([activityName, category]) => {
      const activitySlug = slugify(activityName);
      return {
        slug: activitySlug,
        name: cgActivityDisplayName(slug, activitySlug, activityName),
        category,
        designationCode: `${code}-${activitySlug.toUpperCase().replace(/-/g, "")}`,
      };
    }),
  };
};

export const CG_SCHOOLS: CGSchool[] = [
  school("cghs", "Center Grove High School", "CGHS", "high", HIGH),
  school("cgmsc", "Center Grove Middle School Central", "CGMS Central", "middle", MIDDLE),
  school("cgmsn", "Center Grove Middle School North", "CGMS North", "middle", MIDDLE),
  school("cge", "Center Grove Elementary", "Center Grove Elementary", "elementary", ELEMENTARY),
  school("mge", "Maple Grove Elementary", "Maple Grove Elementary", "elementary", ELEMENTARY),
  school("nge", "North Grove Elementary", "North Grove Elementary", "elementary", ELEMENTARY),
  school("pge", "Pleasant Grove Elementary", "Pleasant Grove Elementary", "elementary", ELEMENTARY),
  school("sge", "Sugar Grove Elementary", "Sugar Grove Elementary", "elementary", ELEMENTARY),
  school("wge", "Walnut Grove Elementary", "Walnut Grove Elementary", "elementary", ELEMENTARY),
];

export const getCGSchool = (slug: string) => CG_SCHOOLS.find((s) => s.slug === slug);
export const getCGActivity = (schoolSlug: string, activitySlug: string) =>
  getCGSchool(schoolSlug)?.activities.find((a) => a.slug === activitySlug);

/** A school's activities grouped by category, in page order; empty categories are left out. */
export function groupCGActivities(s: CGSchool): Array<{ category: CGActivityCategory; activities: CGActivity[] }> {
  return CG_ACTIVITY_CATEGORIES.flatMap((category) => {
    const activities = s.activities.filter((a) => a.category === category);
    return activities.length > 0 ? [{ category, activities }] : [];
  });
}

/** Short school links: /center-grove/cghs -> /center-grove/schools/cghs. Null for anything else. */
export function cgSchoolRedirectTarget(code: string): string | null {
  const s = getCGSchool(code.trim().toLowerCase());
  return s ? `/center-grove/schools/${s.slug}` : null;
}
