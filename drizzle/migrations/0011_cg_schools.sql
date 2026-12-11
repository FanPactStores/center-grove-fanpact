-- One structure for schools and summer youth leagues.
ALTER TABLE public.cg_programs
  ADD COLUMN kind text NOT NULL DEFAULT 'league' CHECK (kind IN ('school', 'league')),
  ADD COLUMN level text CHECK (level IN ('elementary', 'middle', 'high')),
  ADD COLUMN payee_name text,
  ADD COLUMN payout_method text NOT NULL DEFAULT 'ach_check' CHECK (payout_method IN ('ach_check', 'stripe'));

ALTER TABLE public.cg_teams
  ADD COLUMN category text CHECK (category IN ('athletics', 'performing_arts', 'club', 'class', 'general'));

COMMENT ON COLUMN public.cg_programs.kind IS 'school or league. A school''s activities are its cg_teams rows with a category.';
COMMENT ON COLUMN public.cg_teams.category IS 'Set for school activities only; league teams leave it empty.';

GRANT SELECT (kind, level, payee_name, payout_method) ON public.cg_programs TO authenticated;
GRANT SELECT (category) ON public.cg_teams TO authenticated;

INSERT INTO public.cg_programs (slug, name, short_name, designation_code, kind, level, payee_name, payout_method) VALUES
('cghs', 'Center Grove High School', 'CGHS', 'CGCA-CGHS', 'school', 'high', 'Center Grove High School Extracurricular Account', 'ach_check'),
('cgmsc', 'Center Grove Middle School Central', 'CGMS Central', 'CGCA-CGMSC', 'school', 'middle', 'Center Grove Middle School Central Extracurricular Account', 'ach_check'),
('cgmsn', 'Center Grove Middle School North', 'CGMS North', 'CGCA-CGMSN', 'school', 'middle', 'Center Grove Middle School North Extracurricular Account', 'ach_check'),
('cge', 'Center Grove Elementary', 'Center Grove Elementary', 'CGCA-CGE', 'school', 'elementary', 'Center Grove Elementary Extracurricular Account', 'ach_check'),
('mge', 'Maple Grove Elementary', 'Maple Grove Elementary', 'CGCA-MGE', 'school', 'elementary', 'Maple Grove Elementary Extracurricular Account', 'ach_check'),
('nge', 'North Grove Elementary', 'North Grove Elementary', 'CGCA-NGE', 'school', 'elementary', 'North Grove Elementary Extracurricular Account', 'ach_check'),
('pge', 'Pleasant Grove Elementary', 'Pleasant Grove Elementary', 'CGCA-PGE', 'school', 'elementary', 'Pleasant Grove Elementary Extracurricular Account', 'ach_check'),
('sge', 'Sugar Grove Elementary', 'Sugar Grove Elementary', 'CGCA-SGE', 'school', 'elementary', 'Sugar Grove Elementary Extracurricular Account', 'ach_check'),
('wge', 'Walnut Grove Elementary', 'Walnut Grove Elementary', 'CGCA-WGE', 'school', 'elementary', 'Walnut Grove Elementary Extracurricular Account', 'ach_check')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.cg_teams (program_slug, slug, name, age_group, designation_code, category) VALUES
('cghs', 'general', 'General', '', 'CGCA-CGHS-GENERAL', 'general'),
('cghs', 'athletics-general', 'Athletics - General', '', 'CGCA-CGHS-ATHLETICSGENERAL', 'athletics'),
('cghs', 'football', 'Football', '', 'CGCA-CGHS-FOOTBALL', 'athletics'),
('cghs', 'boys-basketball', 'Boys Basketball', '', 'CGCA-CGHS-BOYSBASKETBALL', 'athletics'),
('cghs', 'girls-basketball', 'Girls Basketball', '', 'CGCA-CGHS-GIRLSBASKETBALL', 'athletics'),
('cghs', 'baseball', 'Baseball', '', 'CGCA-CGHS-BASEBALL', 'athletics'),
('cghs', 'softball', 'Softball', '', 'CGCA-CGHS-SOFTBALL', 'athletics'),
('cghs', 'soccer', 'Soccer', '', 'CGCA-CGHS-SOCCER', 'athletics'),
('cghs', 'swimming', 'Swimming', '', 'CGCA-CGHS-SWIMMING', 'athletics'),
('cghs', 'track-field', 'Track & Field', '', 'CGCA-CGHS-TRACKFIELD', 'athletics'),
('cghs', 'band', 'Band', '', 'CGCA-CGHS-BAND', 'performing_arts'),
('cghs', 'choir', 'Choir', '', 'CGCA-CGHS-CHOIR', 'performing_arts'),
('cghs', 'orchestra', 'Orchestra', '', 'CGCA-CGHS-ORCHESTRA', 'performing_arts'),
('cghs', 'theatre', 'Theatre', '', 'CGCA-CGHS-THEATRE', 'performing_arts'),
('cghs', 'robotics', 'Robotics', '', 'CGCA-CGHS-ROBOTICS', 'club'),
('cghs', 'student-council', 'Student Council', '', 'CGCA-CGHS-STUDENTCOUNCIL', 'club'),
('cghs', 'class-of-2027', 'Class of 2027', '', 'CGCA-CGHS-CLASSOF2027', 'class'),
('cgmsc', 'general', 'General', '', 'CGCA-CGMSC-GENERAL', 'general'),
('cgmsc', 'athletics', 'Athletics', '', 'CGCA-CGMSC-ATHLETICS', 'athletics'),
('cgmsc', 'band', 'Band', '', 'CGCA-CGMSC-BAND', 'performing_arts'),
('cgmsc', 'choir', 'Choir', '', 'CGCA-CGMSC-CHOIR', 'performing_arts'),
('cgmsc', 'clubs', 'Clubs', '', 'CGCA-CGMSC-CLUBS', 'club'),
('cgmsn', 'general', 'General', '', 'CGCA-CGMSN-GENERAL', 'general'),
('cgmsn', 'athletics', 'Athletics', '', 'CGCA-CGMSN-ATHLETICS', 'athletics'),
('cgmsn', 'band', 'Band', '', 'CGCA-CGMSN-BAND', 'performing_arts'),
('cgmsn', 'choir', 'Choir', '', 'CGCA-CGMSN-CHOIR', 'performing_arts'),
('cgmsn', 'clubs', 'Clubs', '', 'CGCA-CGMSN-CLUBS', 'club'),
('cge', 'general', 'General', '', 'CGCA-CGE-GENERAL', 'general'),
('cge', 'student-activities', 'Student Activities', '', 'CGCA-CGE-STUDENTACTIVITIES', 'club'),
('mge', 'general', 'General', '', 'CGCA-MGE-GENERAL', 'general'),
('mge', 'student-activities', 'Student Activities', '', 'CGCA-MGE-STUDENTACTIVITIES', 'club'),
('nge', 'general', 'General', '', 'CGCA-NGE-GENERAL', 'general'),
('nge', 'student-activities', 'Student Activities', '', 'CGCA-NGE-STUDENTACTIVITIES', 'club'),
('pge', 'general', 'General', '', 'CGCA-PGE-GENERAL', 'general'),
('pge', 'student-activities', 'Student Activities', '', 'CGCA-PGE-STUDENTACTIVITIES', 'club'),
('sge', 'general', 'General', '', 'CGCA-SGE-GENERAL', 'general'),
('sge', 'student-activities', 'Student Activities', '', 'CGCA-SGE-STUDENTACTIVITIES', 'club'),
('wge', 'general', 'General', '', 'CGCA-WGE-GENERAL', 'general'),
('wge', 'student-activities', 'Student Activities', '', 'CGCA-WGE-STUDENTACTIVITIES', 'club')
ON CONFLICT (program_slug, slug) DO NOTHING;


-- A child now belongs to a school; team selection for children is retired.
ALTER TABLE public.cg_children
  ADD COLUMN school_slug text,
  ADD COLUMN grade text CHECK (grade IN ('K','1','2','3','4','5','6','7','8','9','10','11','12')),
  ADD COLUMN activities text[] NOT NULL DEFAULT '{}',
  ADD COLUMN share_activity_slug text NOT NULL DEFAULT 'general',
  ADD COLUMN school_confirmed_at timestamptz;

COMMENT ON COLUMN public.cg_children.program_slug IS 'DEPRECATED: replaced by school_slug (children no longer pick a league team).';
COMMENT ON COLUMN public.cg_children.team_slug IS 'DEPRECATED: replaced by school_slug and share_activity_slug.';
COMMENT ON TABLE public.cg_team_changes IS 'DEPRECATED: children no longer pick a team; kept for history.';
COMMENT ON COLUMN public.cg_children.activities IS 'Activities the child takes part in at their school. Display only.';
COMMENT ON COLUMN public.cg_children.share_activity_slug IS 'The school activity that receives the school share (20%) when this child is designated.';
COMMENT ON COLUMN public.cg_children.school_confirmed_at IS 'When the guardian last confirmed school and grade (August reminder).';

-- The private roster can carry a school and grade, copied to the child only on a verified match.
ALTER TABLE public.cg_lookup_roster
  ADD COLUMN school_slug text,
  ADD COLUMN grade text CHECK (grade IN ('K','1','2','3','4','5','6','7','8','9','10','11','12'));

UPDATE public.cg_lookup_roster r SET school_slug = d.school, grade = d.grade
FROM (VALUES
  ('avery', 'cghs', '10'), ('blake', 'cgmsc', '7'), ('casey', 'cge', '3'), ('drew', 'cgmsn', '8'),
  ('emery', 'cghs', '11'), ('finley', 'mge', '2'), ('gray', 'nge', '4'), ('harper', 'cghs', '12'),
  ('jordan', 'pge', 'K'), ('kai', 'sge', '5')
) AS d(first, school, grade)
WHERE r.last_norm = 'demo' AND r.first_norm = d.first;

-- Order snapshot of the school share at purchase time. Older orders keep their old fields.
ALTER TABLE public.cg_drive_orders
  ADD COLUMN school_slug text,
  ADD COLUMN school_name text,
  ADD COLUMN school_payee_name text,
  ADD COLUMN school_activity_slug text,
  ADD COLUMN school_activity_name text,
  ADD COLUMN school_contribution numeric NOT NULL DEFAULT 0 CHECK (school_contribution >= 0);

COMMENT ON COLUMN public.cg_drive_orders.school_contribution IS 'Amount credited to school_slug / school_activity_slug: 20% when a child is designated, 100% when the school or one of its activities is designated.';

GRANT SELECT (school_slug, school_name, school_activity_slug, school_activity_name, school_contribution) ON public.cg_drive_orders TO authenticated;

CREATE INDEX cg_drive_orders_school_idx ON public.cg_drive_orders (school_slug, drive_quarter) WHERE school_slug IS NOT NULL;
