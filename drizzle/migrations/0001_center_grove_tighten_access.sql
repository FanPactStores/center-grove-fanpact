-- New tables came with broad default privileges; keep only what the policies need.
REVOKE ALL ON public.cg_programs, public.cg_teams, public.cg_children, public.cg_team_changes,
  public.cg_designations, public.user_roles, public.cg_lookup_roster
  FROM anon, authenticated;

-- stripe_account_id is deliberately left out of the readable columns.
GRANT SELECT (id, slug, name, short_name, designation_code, active) ON public.cg_programs TO authenticated;
GRANT SELECT (id, program_slug, slug, name, age_group, designation_code, active) ON public.cg_teams TO authenticated;

-- Read-only for signed-in users; every write goes through the server.
GRANT SELECT ON public.cg_children, public.cg_team_changes, public.user_roles TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.cg_designations TO authenticated;