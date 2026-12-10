-- ---------- Roles ----------
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  select exists (
    select 1 from public.user_roles where user_id = _user_id and role = _role
  )
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- mike@fanpact.net becomes an admin once that address has a confirmed account.
CREATE OR REPLACE FUNCTION public.cg_grant_admin_on_confirm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
begin
  begin
    if new.email_confirmed_at is not null and lower(btrim(new.email)) = 'mike@fanpact.net' then
      insert into public.user_roles (user_id, role)
      values (new.id, 'admin')
      on conflict (user_id, role) do nothing;
    end if;
  exception when others then
    -- Never block sign-up or email confirmation because of role assignment.
    raise warning 'cg_grant_admin_on_confirm failed: %', sqlerrm;
  end;
  return new;
end;
$$;
REVOKE EXECUTE ON FUNCTION public.cg_grant_admin_on_confirm() FROM public, anon, authenticated;

CREATE TRIGGER cg_grant_admin_on_confirm
  AFTER INSERT OR UPDATE OF email_confirmed_at, email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.cg_grant_admin_on_confirm();

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'::public.app_role FROM auth.users
WHERE email_confirmed_at IS NOT NULL AND lower(btrim(email)) = 'mike@fanpact.net'
ON CONFLICT (user_id, role) DO NOTHING;

-- ---------- Programs and teams ----------
CREATE TABLE public.cg_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  short_name text NOT NULL,
  designation_code text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  stripe_account_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- stripe_account_id is deliberately left out of the readable columns.
GRANT SELECT (id, slug, name, short_name, designation_code, active) ON public.cg_programs TO authenticated;
GRANT ALL ON public.cg_programs TO service_role;
ALTER TABLE public.cg_programs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users can read programs" ON public.cg_programs
  FOR SELECT TO authenticated USING (true);

CREATE TABLE public.cg_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_slug text NOT NULL REFERENCES public.cg_programs(slug) ON UPDATE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  age_group text NOT NULL DEFAULT '',
  designation_code text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  stripe_account_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (program_slug, slug)
);
GRANT SELECT (id, program_slug, slug, name, age_group, designation_code, active) ON public.cg_teams TO authenticated;
GRANT ALL ON public.cg_teams TO service_role;
ALTER TABLE public.cg_teams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users can read teams" ON public.cg_teams
  FOR SELECT TO authenticated USING (true);

-- ---------- Private lookup roster (server only) ----------
CREATE TABLE public.cg_lookup_roster (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_email text NOT NULL,
  child_first_name text NOT NULL,
  child_last_name text NOT NULL,
  program_slug text,
  -- Normalised copies used for matching: case-insensitive, extra spaces ignored, +tag kept.
  email_norm text GENERATED ALWAYS AS (lower(btrim(guardian_email))) STORED,
  first_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(child_first_name), '\s+', ' ', 'g'))) STORED,
  last_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(child_last_name), '\s+', ' ', 'g'))) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_lookup_roster_name_idx ON public.cg_lookup_roster (last_norm, first_norm);
REVOKE ALL ON public.cg_lookup_roster FROM anon, authenticated;
GRANT ALL ON public.cg_lookup_roster TO service_role;
-- RLS on with no policies: no browser client can read or write this table.
ALTER TABLE public.cg_lookup_roster ENABLE ROW LEVEL SECURITY;

-- ---------- Children ----------
CREATE TABLE public.cg_children (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_user_id uuid NOT NULL,
  guardian_email text NOT NULL DEFAULT '',
  first_name text NOT NULL,
  last_name text NOT NULL,
  program_slug text,
  team_slug text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('verified', 'pending', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cg_children_guardian_name_key
  ON public.cg_children (guardian_user_id, lower(first_name), lower(last_name));
CREATE INDEX cg_children_status_idx ON public.cg_children (status, created_at);
-- Read-only for signed-in users; every write goes through the server.
GRANT SELECT ON public.cg_children TO authenticated;
GRANT ALL ON public.cg_children TO service_role;
ALTER TABLE public.cg_children ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Guardians read their own children, admins read all" ON public.cg_children
  FOR SELECT TO authenticated
  USING (
    guardian_user_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'))
  );

-- ---------- Team change log ----------
CREATE TABLE public.cg_team_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.cg_children(id) ON DELETE CASCADE,
  old_team_slug text,
  new_team_slug text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_team_changes_child_idx ON public.cg_team_changes (child_id, changed_at DESC);
GRANT SELECT ON public.cg_team_changes TO authenticated;
GRANT ALL ON public.cg_team_changes TO service_role;
ALTER TABLE public.cg_team_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Guardians read their own children's team changes, admins read all" ON public.cg_team_changes
  FOR SELECT TO authenticated
  USING (
    child_id IN (select id from public.cg_children where guardian_user_id = (select auth.uid()))
    OR (select public.has_role((select auth.uid()), 'admin'))
  );

-- ---------- Designations ----------
CREATE TABLE public.cg_designations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('alliance', 'program', 'team', 'child')),
  target_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.cg_designations TO authenticated;
GRANT ALL ON public.cg_designations TO service_role;
ALTER TABLE public.cg_designations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their own designation" ON public.cg_designations
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users create their own designation" ON public.cg_designations
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users update their own designation" ON public.cg_designations
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- ---------- Seed: programs and teams from center-grove-orgs.ts ----------
INSERT INTO public.cg_programs (slug, name, short_name, designation_code) VALUES
  ('choral-performing-arts', 'Choral & Performing Arts', 'Choral Arts', 'CGCA-CHOR'),
  ('cgyb-baseball', 'Center Grove Youth Baseball (CGYB)', 'Baseball', 'CGCA-BB'),
  ('lassie-league-softball', 'Center Grove Lassie League (Softball)', 'Softball', 'CGCA-SB'),
  ('cgbfl-football-cheer', 'CGBFL — Football & Cheer', 'Football & Cheer', 'CGCA-FB'),
  ('cgbbl-basketball', 'CGBBL / CGGBL — Boys & Girls Basketball', 'Basketball', 'CGCA-BSK'),
  ('scsa-soccer', 'South Central Soccer Academy (SCSA)', 'Soccer', 'CGCA-SOC'),
  ('cgac-aquatics', 'Center Grove Aquatics Club (CGAC)', 'Aquatics', 'CGCA-AQ');

INSERT INTO public.cg_teams (program_slug, slug, name, age_group, designation_code) VALUES
  ('choral-performing-arts', 'cg-sound-system', 'CG Sound System', 'Grades 9–12', 'CGCA-CHOR-CGSOUNDSYSTEM'),
  ('choral-performing-arts', 'the-debtones', 'The Debtones', 'Grades 9–12', 'CGCA-CHOR-THEDEBTONES'),
  ('choral-performing-arts', 'surround-sound', 'Surround Sound', 'Grades 9–12', 'CGCA-CHOR-SURROUNDSOUND'),
  ('choral-performing-arts', 'the-accents', 'The Accents', 'Grades 9–12', 'CGCA-CHOR-THEACCENTS'),
  ('choral-performing-arts', 'counterpoints', 'Counterpoints', 'Grades 9–12', 'CGCA-CHOR-COUNTERPOINTS'),
  ('choral-performing-arts', 'descants', 'Descants', 'Grades 9–12', 'CGCA-CHOR-DESCANTS'),
  ('choral-performing-arts', 'chamber-singers', 'Chamber Singers', 'Grades 9–12', 'CGCA-CHOR-CHAMBERSINGERS'),
  ('choral-performing-arts', 'sound-fx', 'Sound FX', 'Grades 7–8', 'CGCA-CHOR-SOUNDFX'),
  ('choral-performing-arts', 'msc-6th-choir', 'MS Central — 6th Grade Choir', 'Grade 6', 'CGCA-CHOR-MSC6THCHOIR'),
  ('choral-performing-arts', 'msc-choralaliers', 'MS Central — 7th Grade Choralaliers', 'Grade 7', 'CGCA-CHOR-MSCCHORALALIERS'),
  ('choral-performing-arts', 'msc-8th-singers', 'MS Central — 8th Grade Singers', 'Grade 8', 'CGCA-CHOR-MSC8THSINGERS'),
  ('choral-performing-arts', 'msn-6th-vocal', 'MS North — 6th Grade Vocal Ensemble', 'Grade 6', 'CGCA-CHOR-MSN6THVOCAL'),
  ('choral-performing-arts', 'msn-northern-lights', 'MS North — Northern Lights', 'Grades 7–8', 'CGCA-CHOR-MSNNORTHERNLIGHTS'),
  ('choral-performing-arts', 'msn-vocal-majority', 'MS North — Vocal Majority', 'Grades 7–8', 'CGCA-CHOR-MSNVOCALMAJORITY'),
  ('cgyb-baseball', 'rookie-4-5', 'Rookie 4/5', 'Pre-K', 'CGCA-BB-ROOKIE45'),
  ('cgyb-baseball', 'rookie-6', 'Rookie 6', 'Kindergarten', 'CGCA-BB-ROOKIE6'),
  ('cgyb-baseball', 'single-a', 'Single A', 'Grades 1–2', 'CGCA-BB-SINGLEA'),
  ('cgyb-baseball', 'minors', 'Minors', 'Grades 3–4', 'CGCA-BB-MINORS'),
  ('cgyb-baseball', 'majors', 'Majors', 'Grades 5–6', 'CGCA-BB-MAJORS'),
  ('cgyb-baseball', 'seniors', 'Seniors', 'Grades 7–8', 'CGCA-BB-SENIORS'),
  ('cgyb-baseball', 'high-school-division', 'High School Division', 'Grades 9–12', 'CGCA-BB-HIGHSCHOOLDIVISION'),
  ('cgyb-baseball', 'cg-travel-baseball', 'CG Travel Baseball — Trojans Select', '8U–14U', 'CGCA-BB-CGTRAVELBASEBALL'),
  ('cgyb-baseball', '8u-nationals', '8U Nationals', '8U', 'CGCA-BB-8UNATIONALS'),
  ('cgyb-baseball', '10u-nationals', '10U Nationals', '10U', 'CGCA-BB-10UNATIONALS'),
  ('cgyb-baseball', '12u-nationals', '12U Nationals', '12U', 'CGCA-BB-12UNATIONALS'),
  ('lassie-league-softball', '6u', '6U Division', 'Ages 5–6', 'CGCA-SB-6U'),
  ('lassie-league-softball', '8u', '8U Division', 'Ages 7–8', 'CGCA-SB-8U'),
  ('lassie-league-softball', '10u', '10U Division', 'Ages 9–10', 'CGCA-SB-10U'),
  ('lassie-league-softball', '12u', '12U Division', 'Ages 11–12', 'CGCA-SB-12U'),
  ('lassie-league-softball', '14u-18u-hs', '14U / 18U High School Senior', 'Ages 13–18', 'CGCA-SB-14U18UHS'),
  ('lassie-league-softball', 'cg-diamonds-travel', 'CG Diamonds — Travel Fastpitch', '10U–18U', 'CGCA-SB-CGDIAMONDSTRAVEL'),
  ('cgbfl-football-cheer', 'flag-football', 'Flag Football Division', 'Grades K–2', 'CGCA-FB-FLAGFOOTBALL'),
  ('cgbfl-football-cheer', 'bantam-pee-wee', 'Bantam (Pee-Wee)', 'Grade 3', 'CGCA-FB-BANTAMPEEWEE'),
  ('cgbfl-football-cheer', 'minor', 'Minor Division', 'Grades 4–5', 'CGCA-FB-MINOR'),
  ('cgbfl-football-cheer', 'major', 'Major Division', 'Grade 6', 'CGCA-FB-MAJOR'),
  ('cgbfl-football-cheer', 'junior-trojans', 'Junior Trojans (IEFA Travel)', 'Grades 7–8', 'CGCA-FB-JUNIORTROJANS'),
  ('cgbfl-football-cheer', 'rec-cheer', 'CGBFL Rec Cheer Squads', 'Grades K–6', 'CGCA-FB-RECCHEER'),
  ('cgbfl-football-cheer', 'competition-cheer', 'CGBFL Competition Cheer', 'Grades 3–8', 'CGCA-FB-COMPETITIONCHEER'),
  ('cgbbl-basketball', 'rec-1st-grade', 'Trojan Rec — 1st Grade League', 'Grade 1', 'CGCA-BSK-REC1STGRADE'),
  ('cgbbl-basketball', 'rec-2nd-grade', 'Trojan Rec — 2nd Grade League', 'Grade 2', 'CGCA-BSK-REC2NDGRADE'),
  ('cgbbl-basketball', 'rec-3-4-grade', 'Trojan Rec — 3rd & 4th Grade League', 'Grades 3–4', 'CGCA-BSK-REC34GRADE'),
  ('cgbbl-basketball', 'rec-5-6-grade', 'Trojan Rec — 5th & 6th Grade League', 'Grades 5–6', 'CGCA-BSK-REC56GRADE'),
  ('cgbbl-basketball', 'rec-7-8-grade', 'Trojan Rec — 7th & 8th Grade League', 'Grades 7–8', 'CGCA-BSK-REC78GRADE'),
  ('cgbbl-basketball', 'boys-travel-indy-hoops', 'Boys Travel — Indy Hoops', 'Grades 4–8', 'CGCA-BSK-BOYSTRAVELINDYHOOPS'),
  ('cgbbl-basketball', 'girls-travel-ighl', 'Girls Travel — IGHL', 'Grades 4–8', 'CGCA-BSK-GIRLSTRAVELIGHL'),
  ('cgbbl-basketball', 'boys-4th-grade', 'Boys 4th Grade', 'Grade 4', 'CGCA-BSK-BOYS4THGRADE'),
  ('cgbbl-basketball', 'boys-6th-grade', 'Boys 6th Grade', 'Grade 6', 'CGCA-BSK-BOYS6THGRADE'),
  ('cgbbl-basketball', 'boys-8th-grade', 'Boys 8th Grade', 'Grade 8', 'CGCA-BSK-BOYS8THGRADE'),
  ('scsa-soccer', 'rec-soccer', 'SCSA Rec Soccer', 'U4–U19', 'CGCA-SOC-RECSOCCER'),
  ('scsa-soccer', 'topsoccer', 'TOPSoccer', 'All ages', 'CGCA-SOC-TOPSOCCER'),
  ('scsa-soccer', 'youth-academy', 'SCSA Youth Academy (U8–U10)', 'U8–U10', 'CGCA-SOC-YOUTHACADEMY'),
  ('scsa-soccer', 'scsa-red', 'SCSA Eleven — Red (Premier Travel)', 'U11–U19', 'CGCA-SOC-SCSARED'),
  ('scsa-soccer', 'scsa-white', 'SCSA Eleven — White (Competitive Travel)', 'U11–U19', 'CGCA-SOC-SCSAWHITE'),
  ('scsa-soccer', 'scsa-black', 'SCSA Eleven — Black (Select Travel)', 'U11–U19', 'CGCA-SOC-SCSABLACK'),
  ('cgac-aquatics', 'lessons-stroke-school', 'Lessons / Stroke School', 'Ages 4–8', 'CGCA-AQ-LESSONSSTROKESCHOOL'),
  ('cgac-aquatics', 'white-group', 'White Group', 'Ages 7–10', 'CGCA-AQ-WHITEGROUP'),
  ('cgac-aquatics', 'red-group', 'Red Group', 'Ages 9–12', 'CGCA-AQ-REDGROUP'),
  ('cgac-aquatics', 'black-group', 'Black Group', 'Ages 11–14', 'CGCA-AQ-BLACKGROUP'),
  ('cgac-aquatics', 'senior-elite', 'Senior / Elite Group', 'Ages 14–18', 'CGCA-AQ-SENIORELITE');

-- ---------- Seed: test lookup roster ----------
INSERT INTO public.cg_lookup_roster (guardian_email, child_first_name, child_last_name) VALUES
  ('mikemcmillan2182+guardian1@gmail.com', 'Alex', 'Testerson'),
  ('mikemcmillan2182+guardian1@gmail.com', 'Jordan', 'Testerson'),
  ('mikemcmillan2182+guardian2@gmail.com', 'Riley', 'Sample');