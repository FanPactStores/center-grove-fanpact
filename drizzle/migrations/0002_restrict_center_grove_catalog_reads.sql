DROP POLICY "Signed-in users can read programs" ON public.cg_programs;
CREATE POLICY "Signed-in users can read programs"
ON public.cg_programs
FOR SELECT
TO authenticated
USING ((select auth.uid()) IS NOT NULL AND active = true);

DROP POLICY "Signed-in users can read teams" ON public.cg_teams;
CREATE POLICY "Signed-in users can read teams"
ON public.cg_teams
FOR SELECT
TO authenticated
USING ((select auth.uid()) IS NOT NULL AND active = true);