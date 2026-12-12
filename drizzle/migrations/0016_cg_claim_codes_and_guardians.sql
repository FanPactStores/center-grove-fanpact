-- ---------- Audit: how a child was verified ----------
ALTER TABLE public.cg_children
  ADD COLUMN verified_via text CHECK (verified_via IN ('claim_code', 'roster', 'approval')),
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN guardian_attested_at timestamptz;
UPDATE public.cg_children SET verified_via = 'roster', verified_at = created_at WHERE status = 'verified';
COMMENT ON COLUMN public.cg_children.guardian_user_id IS 'The payout guardian (the one who linked the child). Other guardians are in cg_child_guardians.';

-- ---------- Claim code batches ----------
CREATE TABLE public.cg_claim_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_slug text NOT NULL REFERENCES public.cg_programs(slug),
  label text NOT NULL,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_claim_batches_school_idx ON public.cg_claim_batches (school_slug, created_at DESC);
REVOKE ALL ON public.cg_claim_batches FROM anon, authenticated;
GRANT ALL ON public.cg_claim_batches TO service_role;
ALTER TABLE public.cg_claim_batches ENABLE ROW LEVEL SECURITY;

-- ---------- Claim codes: blank, they carry only the school ----------
CREATE TABLE public.cg_claim_codes (
  code text PRIMARY KEY CHECK (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  school_slug text NOT NULL REFERENCES public.cg_programs(slug),
  batch_id uuid NOT NULL REFERENCES public.cg_claim_batches(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'unused' CHECK (status IN ('unused', 'claimed', 'void')),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claimed_by_user uuid,
  child_id uuid REFERENCES public.cg_children(id) ON DELETE SET NULL,
  voided_at timestamptz,
  replaced_by text
);
CREATE INDEX cg_claim_codes_batch_idx ON public.cg_claim_codes (batch_id, status);
CREATE INDEX cg_claim_codes_child_idx ON public.cg_claim_codes (child_id);
CREATE INDEX cg_claim_codes_school_idx ON public.cg_claim_codes (school_slug);
REVOKE ALL ON public.cg_claim_codes FROM anon, authenticated;
GRANT ALL ON public.cg_claim_codes TO service_role;
-- RLS on with no policies: no browser client can read or write this table.
ALTER TABLE public.cg_claim_codes ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.cg_claim_batch_counts()
RETURNS TABLE (batch_id uuid, status text, n bigint)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT c.batch_id, c.status, count(*) FROM public.cg_claim_codes c GROUP BY c.batch_id, c.status
$$;
REVOKE ALL ON FUNCTION public.cg_claim_batch_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_claim_batch_counts() TO service_role;

-- ---------- Failed code attempts (limit per account) ----------
CREATE TABLE public.cg_claim_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_claim_attempts_user_idx ON public.cg_claim_attempts (user_id, created_at DESC);
REVOKE ALL ON public.cg_claim_attempts FROM anon, authenticated;
GRANT ALL ON public.cg_claim_attempts TO service_role;
ALTER TABLE public.cg_claim_attempts ENABLE ROW LEVEL SECURITY;

-- ---------- School admins, assigned by email per school ----------
CREATE TABLE public.cg_school_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_slug text NOT NULL REFERENCES public.cg_programs(slug),
  email text NOT NULL,
  email_norm text GENERATED ALWAYS AS (lower(btrim(email))) STORED,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cg_school_admins_school_email_key ON public.cg_school_admins (school_slug, email_norm);
CREATE INDEX cg_school_admins_email_idx ON public.cg_school_admins (email_norm);
REVOKE ALL ON public.cg_school_admins FROM anon, authenticated;
GRANT ALL ON public.cg_school_admins TO service_role;
ALTER TABLE public.cg_school_admins ENABLE ROW LEVEL SECURITY;

-- The schools the signed-in account is a school admin of (confirmed email only).
CREATE FUNCTION public.cg_my_admin_schools()
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.school_slug
  FROM public.cg_school_admins s
  JOIN auth.users u ON lower(btrim(u.email)) = s.email_norm
  WHERE u.id = (SELECT auth.uid()) AND u.email_confirmed_at IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.cg_my_admin_schools() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cg_my_admin_schools() TO authenticated, service_role;

-- ---------- Additional guardians ----------
CREATE TABLE public.cg_child_guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.cg_children(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (child_id, user_id)
);
CREATE INDEX cg_child_guardians_user_idx ON public.cg_child_guardians (user_id, child_id);
REVOKE ALL ON public.cg_child_guardians FROM anon, authenticated;
GRANT SELECT ON public.cg_child_guardians TO authenticated;
GRANT ALL ON public.cg_child_guardians TO service_role;
ALTER TABLE public.cg_child_guardians ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Guardians read their own guardian links" ON public.cg_child_guardians
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

CREATE TABLE public.cg_guardian_invites (
  token text PRIMARY KEY,
  child_id uuid NOT NULL REFERENCES public.cg_children(id) ON DELETE CASCADE,
  invited_by uuid NOT NULL,
  email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_by uuid,
  accepted_at timestamptz
);
CREATE INDEX cg_guardian_invites_child_idx ON public.cg_guardian_invites (child_id);
REVOKE ALL ON public.cg_guardian_invites FROM anon, authenticated;
GRANT ALL ON public.cg_guardian_invites TO service_role;
ALTER TABLE public.cg_guardian_invites ENABLE ROW LEVEL SECURITY;

-- A second guardian can read the children they were invited to.
ALTER POLICY "Guardians read their own children, admins read all" ON public.cg_children
  USING (
    guardian_user_id = (select auth.uid())
    OR id IN (SELECT g.child_id FROM public.cg_child_guardians g WHERE g.user_id = (select auth.uid()))
    OR (select public.has_role((select auth.uid()), 'admin'))
  );