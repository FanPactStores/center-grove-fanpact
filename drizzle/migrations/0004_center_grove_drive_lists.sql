ALTER TABLE public.cg_drive_products
  ADD COLUMN min_qty integer NOT NULL DEFAULT 1,
  ADD COLUMN units_per_case integer,
  ADD COLUMN case_price numeric(10,2),
  ADD COLUMN case_option_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN gallery_urls text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.cg_drive_products
  ADD CONSTRAINT cg_drive_products_min_qty_check CHECK (min_qty >= 1 AND min_qty <= 99);

-- One saved Pantry Drive list per account.
CREATE TABLE public.cg_drive_lists (
  user_id uuid PRIMARY KEY,
  household jsonb NOT NULL DEFAULT '{}'::jsonb,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.cg_drive_lists FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.cg_drive_lists TO authenticated;
GRANT ALL ON public.cg_drive_lists TO service_role;

ALTER TABLE public.cg_drive_lists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read their own drive list" ON public.cg_drive_lists
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users create their own drive list" ON public.cg_drive_lists
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users update their own drive list" ON public.cg_drive_lists
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- Every save is tidied on the way in: only active catalog products, one line per product,
-- and never a quantity below the product's minimum.
CREATE OR REPLACE FUNCTION public.cg_drive_lists_tidy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF jsonb_typeof(NEW.items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'cg_drive_lists.items must be a list';
  END IF;
  IF jsonb_typeof(NEW.household) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'cg_drive_lists.household must be an object';
  END IF;
  IF jsonb_array_length(NEW.items) > 500 THEN
    RAISE EXCEPTION 'cg_drive_lists.items is too long';
  END IF;

  NEW.items := COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'product_id', p.product_id,
        'qty', LEAST(GREATEST((e.item->>'qty')::integer, p.min_qty), 99),
        'suggested', COALESCE((e.item->>'suggested')::boolean, false),
        'touched', COALESCE((e.item->>'touched')::boolean, false)
      ) ORDER BY e.ord
    )
    FROM (
      SELECT DISTINCT ON (i.item->>'product_id') i.item, i.ord
      FROM jsonb_array_elements(NEW.items) WITH ORDINALITY AS i(item, ord)
      ORDER BY i.item->>'product_id', i.ord
    ) e
    JOIN public.cg_drive_products p
      ON p.product_id = e.item->>'product_id' AND p.active = true
  ), '[]'::jsonb);

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cg_drive_lists_tidy() FROM public, anon, authenticated;

CREATE TRIGGER cg_drive_lists_tidy
  BEFORE INSERT OR UPDATE ON public.cg_drive_lists
  FOR EACH ROW EXECUTE FUNCTION public.cg_drive_lists_tidy();

-- Average quarterly spend per section (or subcategory). Empty until the owner supplies figures.
CREATE TABLE public.cg_section_benchmarks (
  section text PRIMARY KEY,
  avg_quarterly_spend numeric(10,2)
);

REVOKE ALL ON public.cg_section_benchmarks FROM anon, authenticated;
GRANT SELECT ON public.cg_section_benchmarks TO authenticated;
GRANT ALL ON public.cg_section_benchmarks TO service_role;

ALTER TABLE public.cg_section_benchmarks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read spend benchmarks" ON public.cg_section_benchmarks
  FOR SELECT TO authenticated USING ((select auth.uid()) IS NOT NULL);

-- Catalog replace now carries units_per_case and case_price. Admin-set values
-- (min_qty, case switch, chosen photo, extra photos) survive a re-upload.
CREATE OR REPLACE FUNCTION public.cg_replace_drive_products(_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  _count integer;
BEGIN
  IF _rows IS NULL OR jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) = 0 THEN
    RAISE EXCEPTION 'cg_replace_drive_products needs at least one product';
  END IF;

  DELETE FROM public.cg_drive_products t
  WHERE t.product_id NOT IN (
    SELECT r.product_id FROM jsonb_to_recordset(_rows) AS r(product_id text)
  );

  INSERT INTO public.cg_drive_products AS t (
    product_id, supplier, supplier_sku, upc, store_category, store_subcategory,
    drive_section, drive_subcategory, drive_segment, best_value_rank, is_recommended_pick,
    brand, product_name, unit_size, product_url, fanpact_price, retail_price,
    savings_per_unit, show_savings, contribution_per_unit, child_share_per_unit,
    team_share_per_unit, rec_qty, rec_qty_basis, audience, seasonal, size_variant,
    price_status, campaign_only, active, units_per_case, case_price, image_url
  )
  SELECT
    r.product_id, r.supplier, r.supplier_sku, r.upc, r.store_category, r.store_subcategory,
    r.drive_section, r.drive_subcategory, r.drive_segment, r.best_value_rank, r.is_recommended_pick,
    r.brand, r.product_name, r.unit_size, r.product_url, r.fanpact_price, r.retail_price,
    r.savings_per_unit, r.show_savings, r.contribution_per_unit, r.child_share_per_unit,
    r.team_share_per_unit, r.rec_qty, r.rec_qty_basis, r.audience, r.seasonal, r.size_variant,
    r.price_status, r.campaign_only, r.active, r.units_per_case, r.case_price, r.image_url
  FROM jsonb_to_recordset(_rows) AS r(
    product_id text, supplier text, supplier_sku text, upc text, store_category text,
    store_subcategory text, drive_section text, drive_subcategory text, drive_segment text,
    best_value_rank integer, is_recommended_pick boolean, brand text, product_name text,
    unit_size text, product_url text, fanpact_price numeric(10,2), retail_price numeric(10,2),
    savings_per_unit numeric(10,2), show_savings boolean, contribution_per_unit numeric(10,2),
    child_share_per_unit numeric(10,2), team_share_per_unit numeric(10,2), rec_qty integer,
    rec_qty_basis text, audience text, seasonal boolean, size_variant boolean,
    price_status text, campaign_only boolean, active boolean, units_per_case integer,
    case_price numeric(10,2), image_url text
  )
  ON CONFLICT (product_id) DO UPDATE SET
    supplier = EXCLUDED.supplier,
    supplier_sku = EXCLUDED.supplier_sku,
    upc = EXCLUDED.upc,
    store_category = EXCLUDED.store_category,
    store_subcategory = EXCLUDED.store_subcategory,
    drive_section = EXCLUDED.drive_section,
    drive_subcategory = EXCLUDED.drive_subcategory,
    drive_segment = EXCLUDED.drive_segment,
    best_value_rank = EXCLUDED.best_value_rank,
    is_recommended_pick = EXCLUDED.is_recommended_pick,
    brand = EXCLUDED.brand,
    product_name = EXCLUDED.product_name,
    unit_size = EXCLUDED.unit_size,
    product_url = EXCLUDED.product_url,
    fanpact_price = EXCLUDED.fanpact_price,
    retail_price = EXCLUDED.retail_price,
    savings_per_unit = EXCLUDED.savings_per_unit,
    show_savings = EXCLUDED.show_savings,
    contribution_per_unit = EXCLUDED.contribution_per_unit,
    child_share_per_unit = EXCLUDED.child_share_per_unit,
    team_share_per_unit = EXCLUDED.team_share_per_unit,
    rec_qty = EXCLUDED.rec_qty,
    rec_qty_basis = EXCLUDED.rec_qty_basis,
    audience = EXCLUDED.audience,
    seasonal = EXCLUDED.seasonal,
    size_variant = EXCLUDED.size_variant,
    price_status = EXCLUDED.price_status,
    campaign_only = EXCLUDED.campaign_only,
    active = EXCLUDED.active,
    units_per_case = EXCLUDED.units_per_case,
    case_price = EXCLUDED.case_price,
    image_url = COALESCE(
      EXCLUDED.image_url,
      CASE WHEN t.product_url = EXCLUDED.product_url THEN t.image_url END
    ),
    gallery_urls = CASE WHEN t.product_url = EXCLUDED.product_url THEN t.gallery_urls ELSE '{}'::text[] END;

  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cg_replace_drive_products(jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_replace_drive_products(jsonb) TO service_role;