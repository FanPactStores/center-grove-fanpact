-- A third kind of organization: the Center Grove Education Foundation payee.
ALTER TABLE public.cg_programs DROP CONSTRAINT cg_programs_kind_check;
ALTER TABLE public.cg_programs
  ADD CONSTRAINT cg_programs_kind_check CHECK (kind = ANY (ARRAY['school'::text, 'league'::text, 'foundation'::text]));

-- Personal support codes: 6 characters, no look-alikes (I, O, 0, 1).
CREATE OR REPLACE FUNCTION public.cg_new_support_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
  code text := '';
BEGIN
  -- The first 6 bytes of a random UUID are fully random.
  FOR i IN 0..5 LOOP
    code := code || pg_catalog.substr(alphabet, 1 + (pg_catalog.get_byte(bytes, i) % 32), 1);
  END LOOP;
  RETURN code;
END
$$;
REVOKE ALL ON FUNCTION public.cg_new_support_code() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_new_support_code() TO service_role;

ALTER TABLE public.cg_children
  ADD COLUMN search_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN search_consent_at timestamptz,
  ADD COLUMN support_code text NOT NULL DEFAULT public.cg_new_support_code(),
  ADD COLUMN first_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(first_name), '\s+', ' ', 'g'))) STORED,
  ADD COLUMN last_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(last_name), '\s+', ' ', 'g'))) STORED;

CREATE UNIQUE INDEX cg_children_support_code_key ON public.cg_children (support_code);
CREATE INDEX cg_children_name_norm_idx ON public.cg_children (first_norm, last_norm);

-- Students a supporter has found or joined by code. Server-only.
CREATE TABLE public.cg_supported_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  child_id uuid NOT NULL REFERENCES public.cg_children(id) ON DELETE CASCADE,
  added_via text NOT NULL CHECK (added_via IN ('search', 'code')),
  show_name boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, child_id)
);
CREATE INDEX cg_supported_students_child_id_idx ON public.cg_supported_students (child_id);
REVOKE ALL ON public.cg_supported_students FROM anon, authenticated;
GRANT ALL ON public.cg_supported_students TO service_role;
ALTER TABLE public.cg_supported_students ENABLE ROW LEVEL SECURITY;

-- Recent lookups per visitor, for the search limit. Server-only.
CREATE TABLE public.cg_student_lookups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('search', 'code')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cg_student_lookups_visitor_idx ON public.cg_student_lookups (visitor, kind, created_at);
REVOKE ALL ON public.cg_student_lookups FROM anon, authenticated;
GRANT ALL ON public.cg_student_lookups TO service_role;
ALTER TABLE public.cg_student_lookups ENABLE ROW LEVEL SECURITY;

-- What an order sent to the Center Grove Education Foundation, and why.
ALTER TABLE public.cg_drive_orders
  ADD COLUMN cgef_contribution numeric NOT NULL DEFAULT 0 CHECK (cgef_contribution >= 0),
  ADD COLUMN cgef_source text CHECK (cgef_source IN ('undesignated', 'chosen', 'student_only'));