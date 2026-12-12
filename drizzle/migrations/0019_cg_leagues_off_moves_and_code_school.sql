ALTER TABLE public.cg_children ADD COLUMN code_school_slug text;
UPDATE public.cg_children c SET code_school_slug = k.school_slug
FROM public.cg_claim_codes k
WHERE k.child_id = c.id AND k.status = 'claimed' AND c.verified_via = 'claim_code';

ALTER TABLE public.cg_child_changes ADD COLUMN note text, ADD COLUMN seen_at timestamptz;
CREATE INDEX cg_child_changes_unseen_idx ON public.cg_child_changes (child_id) WHERE note IS NOT NULL AND seen_at IS NULL;

CREATE TABLE public.cg_designation_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  old_type text NOT NULL,
  old_target text,
  new_type text NOT NULL,
  new_target text,
  source text NOT NULL CHECK (source IN ('guardian', 'automatic', 'admin')),
  note text,
  actor_user_id uuid,
  changed_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz
);
CREATE INDEX cg_designation_changes_user_idx ON public.cg_designation_changes (user_id, changed_at);
REVOKE ALL ON public.cg_designation_changes FROM anon, authenticated;
GRANT ALL ON public.cg_designation_changes TO service_role;
ALTER TABLE public.cg_designation_changes ENABLE ROW LEVEL SECURITY;

-- Same as before, plus the school from the family code and a reason on each log entry.
CREATE OR REPLACE FUNCTION public.cg_apply_child_change(_child uuid, _patch jsonb, _log jsonb)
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
    guardian_attested_at = r.guardian_attested_at,
    code_school_slug = r.code_school_slug
  FROM (
    SELECT (jsonb_populate_record(c2, _patch - 'id' - 'guardian_user_id')).*
    FROM public.cg_children c2 WHERE c2.id = _child FOR UPDATE
  ) r
  WHERE c.id = _child;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 0 THEN RETURN false; END IF;
  INSERT INTO public.cg_child_changes (child_id, field, old_value, new_value, source, actor_user_id, note)
  SELECT _child, e->>'field', e->>'old_value', e->>'new_value', e->>'source', NULLIF(e->>'actor_user_id', '')::uuid, NULLIF(e->>'note', '')
  FROM jsonb_array_elements(coalesce(_log, '[]'::jsonb)) e;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cg_apply_child_change(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_apply_child_change(uuid, jsonb, jsonb) TO service_role;

-- Moves one family's league designation to the default (the foundation) and logs it, all or nothing.
-- Does nothing when the family has changed its choice in the meantime.
CREATE FUNCTION public.cg_leagues_off_move_designation(_user uuid, _old_type text, _old_target text, _note text)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  _n integer;
BEGIN
  UPDATE public.cg_designations SET type = 'alliance', target_id = NULL, updated_at = now()
  WHERE user_id = _user AND type = _old_type AND target_id = _old_target;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 0 THEN RETURN false; END IF;
  INSERT INTO public.cg_designation_changes (user_id, old_type, old_target, new_type, new_target, source, note)
  VALUES (_user, _old_type, _old_target, 'alliance', NULL, 'automatic', _note);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cg_leagues_off_move_designation(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_leagues_off_move_designation(uuid, text, text, text) TO service_role;