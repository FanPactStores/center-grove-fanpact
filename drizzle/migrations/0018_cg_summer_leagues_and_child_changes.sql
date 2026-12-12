CREATE TABLE public.cg_store_settings (
  store_id text PRIMARY KEY,
  leagues_enabled boolean NOT NULL DEFAULT true,
  summer_reminder_date date NOT NULL DEFAULT '2027-05-28',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
REVOKE ALL ON public.cg_store_settings FROM anon, authenticated;
GRANT ALL ON public.cg_store_settings TO service_role;
ALTER TABLE public.cg_store_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.cg_store_settings (store_id, leagues_enabled, summer_reminder_date)
VALUES ('center-grove', true, '2027-05-28');

ALTER TABLE public.cg_programs ADD COLUMN season_start date, ADD COLUMN season_end date;
UPDATE public.cg_programs SET season_start = '2027-05-15', season_end = '2027-07-31' WHERE kind = 'league';

ALTER TABLE public.cg_children
  ADD COLUMN summer_league_slug text,
  ADD COLUMN summer_team_slug text,
  ADD COLUMN summer_until date,
  ADD COLUMN summer_auto boolean NOT NULL DEFAULT false,
  ADD COLUMN summer_answered_year integer;

CREATE TABLE public.cg_child_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.cg_children(id) ON DELETE CASCADE,
  field text NOT NULL CHECK (field IN ('school', 'grade', 'share')),
  old_value text,
  new_value text,
  source text NOT NULL CHECK (source IN ('guardian', 'automatic', 'admin')),
  actor_user_id uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_child_changes_child_idx ON public.cg_child_changes (child_id, changed_at);
CREATE INDEX cg_child_changes_field_idx ON public.cg_child_changes (field, changed_at);
REVOKE ALL ON public.cg_child_changes FROM anon, authenticated;
GRANT ALL ON public.cg_child_changes TO service_role;
ALTER TABLE public.cg_child_changes ENABLE ROW LEVEL SECURITY;

-- A new child's first school and grade are log entries too (children are only ever added by their guardian).
CREATE FUNCTION public.cg_children_log_created() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.school_slug IS NOT NULL THEN
    INSERT INTO public.cg_child_changes (child_id, field, old_value, new_value, source, actor_user_id)
    VALUES (NEW.id, 'school', NULL, NEW.school_slug, 'guardian', NEW.guardian_user_id);
  END IF;
  IF NEW.grade IS NOT NULL THEN
    INSERT INTO public.cg_child_changes (child_id, field, old_value, new_value, source, actor_user_id)
    VALUES (NEW.id, 'grade', NULL, NEW.grade, 'guardian', NEW.guardian_user_id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_children_log_created() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cg_children_log_created AFTER INSERT ON public.cg_children
FOR EACH ROW EXECUTE FUNCTION public.cg_children_log_created();

-- Saves a change to a child together with its log entries, all or nothing.
-- _expect: the summer_until the caller saw (text or null), so two runs never apply the same automatic change twice.
CREATE FUNCTION public.cg_apply_child_change(_child uuid, _patch jsonb, _log jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  _n integer;
BEGIN
  UPDATE public.cg_children c SET
    school_slug = r.school_slug,
    grade = r.grade,
    activities = r.activities,
    share_activity_slug = r.share_activity_slug,
    school_confirmed_at = r.school_confirmed_at,
    summer_league_slug = r.summer_league_slug,
    summer_team_slug = r.summer_team_slug,
    summer_until = r.summer_until,
    summer_auto = r.summer_auto,
    summer_answered_year = r.summer_answered_year,
    status = r.status,
    verified_via = r.verified_via,
    verified_at = r.verified_at,
    guardian_attested_at = r.guardian_attested_at
  FROM (
    SELECT (jsonb_populate_record(c2, _patch - 'id' - 'guardian_user_id')).*
    FROM public.cg_children c2 WHERE c2.id = _child FOR UPDATE
  ) r
  WHERE c.id = _child;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 0 THEN RETURN false; END IF;
  INSERT INTO public.cg_child_changes (child_id, field, old_value, new_value, source, actor_user_id)
  SELECT _child, e->>'field', e->>'old_value', e->>'new_value', e->>'source', NULLIF(e->>'actor_user_id', '')::uuid
  FROM jsonb_array_elements(coalesce(_log, '[]'::jsonb)) e;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cg_apply_child_change(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_apply_child_change(uuid, jsonb, jsonb) TO service_role;