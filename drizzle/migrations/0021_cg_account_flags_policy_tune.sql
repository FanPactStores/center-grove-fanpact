ALTER POLICY "Families read their own account flags" ON public.cg_account_flags
  USING (user_id = (select auth.uid()));