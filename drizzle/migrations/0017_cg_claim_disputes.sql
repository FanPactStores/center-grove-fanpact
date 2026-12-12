-- Dispute fix: unlink a claimed family code, and a replacement code for the rightful family.

ALTER TABLE public.cg_children ADD COLUMN recheck_requested_at timestamptz;
COMMENT ON COLUMN public.cg_children.recheck_requested_at IS
  'Set when a school or FanPact admin unlinked this child''s family code. While set (status pending) the child earns nothing new. Cleared when the child is verified or rejected.';

ALTER TABLE public.cg_claim_codes ADD COLUMN unlinked_at timestamptz;
COMMENT ON COLUMN public.cg_claim_codes.unlinked_at IS 'Set when a claimed code was unlinked in a dispute (status becomes void).';

-- Who unlinked or replaced which code, and why. Append-only by convention; server-only.
CREATE TABLE public.cg_claim_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  school_slug text NOT NULL,
  action text NOT NULL CHECK (action IN ('unlink', 'replacement')),
  reason text NOT NULL DEFAULT '',
  replacement_code text,
  child_id uuid,
  guardian_user_id uuid,
  actor_user_id uuid NOT NULL,
  actor_email text NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('fanpact_admin', 'school_admin')),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cg_claim_disputes_unlink_reason CHECK (action <> 'unlink' OR length(btrim(reason)) >= 3)
);
CREATE INDEX cg_claim_disputes_code_idx ON public.cg_claim_disputes (code, created_at);
CREATE INDEX cg_claim_disputes_school_idx ON public.cg_claim_disputes (school_slug, created_at DESC);
REVOKE ALL ON public.cg_claim_disputes FROM anon, authenticated;
GRANT ALL ON public.cg_claim_disputes TO service_role;
-- RLS on with no policies: no browser client can read or write this table.
ALTER TABLE public.cg_claim_disputes ENABLE ROW LEVEL SECURITY;

-- A recheck ends the moment the child is verified or rejected, whichever path does it.
CREATE FUNCTION public.cg_children_clear_recheck()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'pending' THEN
    NEW.recheck_requested_at := NULL;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.cg_children_clear_recheck() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cg_children_clear_recheck
  BEFORE INSERT OR UPDATE ON public.cg_children
  FOR EACH ROW EXECUTE FUNCTION public.cg_children_clear_recheck();

-- Unlink a claimed code: the code stops working, its child moves to pending for a recheck,
-- and the log entry is written, all or nothing. False when the code is not claimed (any more).
CREATE FUNCTION public.cg_unlink_claim(_code text, _reason text, _actor uuid, _actor_email text, _actor_role text)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  _row public.cg_claim_codes%ROWTYPE;
BEGIN
  IF length(btrim(coalesce(_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'a reason is required to unlink a claim';
  END IF;
  UPDATE public.cg_claim_codes
     SET status = 'void', voided_at = now(), unlinked_at = now()
   WHERE code = _code AND status = 'claimed'
   RETURNING * INTO _row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF _row.child_id IS NOT NULL THEN
    UPDATE public.cg_children
       SET status = 'pending', verified_via = NULL, verified_at = NULL, recheck_requested_at = now()
     WHERE id = _row.child_id AND status = 'verified';
  END IF;
  INSERT INTO public.cg_claim_disputes
    (code, school_slug, action, reason, child_id, guardian_user_id, actor_user_id, actor_email, actor_role, is_demo)
  VALUES
    (_row.code, _row.school_slug, 'unlink', btrim(_reason), _row.child_id, _row.claimed_by_user, _actor, _actor_email, _actor_role, _row.is_demo);
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.cg_unlink_claim(text, text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_unlink_claim(text, text, uuid, text, text) TO service_role;

-- Records the replacement code issued for an unlinked code, once. False when the code
-- was not unlinked or already has a replacement.
CREATE FUNCTION public.cg_replace_unlinked_claim(_code text, _replacement text, _actor uuid, _actor_email text, _actor_role text)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  _row public.cg_claim_codes%ROWTYPE;
BEGIN
  UPDATE public.cg_claim_codes
     SET replaced_by = _replacement
   WHERE code = _code AND status = 'void' AND unlinked_at IS NOT NULL AND replaced_by IS NULL
   RETURNING * INTO _row;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO public.cg_claim_disputes
    (code, school_slug, action, replacement_code, child_id, guardian_user_id, actor_user_id, actor_email, actor_role, is_demo)
  VALUES
    (_row.code, _row.school_slug, 'replacement', _replacement, _row.child_id, _row.claimed_by_user, _actor, _actor_email, _actor_role, _row.is_demo);
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.cg_replace_unlinked_claim(text, text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_replace_unlinked_claim(text, text, uuid, text, text) TO service_role;