CREATE OR REPLACE FUNCTION public.cg_is_demo_email(_email text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT starts_with(lower(btrim(coalesce(_email, ''))), 'mikemcmillan2182+guardian');
$$;

COMMENT ON FUNCTION public.cg_is_demo_email(text) IS 'Demo account rule. Keep in step with CG_DEMO_EMAIL_PREFIX in src/lib/cg-demo.ts.';

ALTER TABLE public.cg_children
  ADD COLUMN is_demo boolean GENERATED ALWAYS AS (starts_with(lower(btrim(guardian_email)), 'mikemcmillan2182+guardian')) STORED;
ALTER TABLE public.cg_drive_orders
  ADD COLUMN is_demo boolean GENERATED ALWAYS AS (starts_with(lower(btrim(customer_email)), 'mikemcmillan2182+guardian')) STORED;
ALTER TABLE public.cg_lookup_roster
  ADD COLUMN is_demo boolean GENERATED ALWAYS AS (starts_with(lower(btrim(guardian_email)), 'mikemcmillan2182+guardian')) STORED;

COMMENT ON COLUMN public.cg_children.is_demo IS 'Demo account data: exclude from reports, contribution totals and payouts.';
COMMENT ON COLUMN public.cg_drive_orders.is_demo IS 'Demo account data: exclude from reports, contribution totals and payouts.';
COMMENT ON COLUMN public.cg_lookup_roster.is_demo IS 'Demo roster entry (fictional child).';