CREATE TABLE public.cg_account_flags (
  user_id uuid PRIMARY KEY,
  designation_chosen_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.cg_account_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cg_account_flags TO authenticated;
GRANT ALL ON public.cg_account_flags TO service_role;
ALTER TABLE public.cg_account_flags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Families read their own account flags" ON public.cg_account_flags
  FOR SELECT TO authenticated USING (user_id = auth.uid());
COMMENT ON TABLE public.cg_account_flags IS 'One row per Center Grove account that has chosen who to support; written only by the trigger on cg_designations and by server code.';

INSERT INTO public.cg_account_flags (user_id, designation_chosen_at)
SELECT user_id, updated_at FROM public.cg_designations
ON CONFLICT (user_id) DO NOTHING;

CREATE FUNCTION public.cg_mark_designation_chosen()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.cg_account_flags (user_id) VALUES (NEW.user_id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cg_mark_designation_chosen() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER cg_designations_mark_chosen
AFTER INSERT OR UPDATE ON public.cg_designations
FOR EACH ROW EXECUTE FUNCTION public.cg_mark_designation_chosen();