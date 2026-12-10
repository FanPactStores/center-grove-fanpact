ALTER TABLE public.cg_drive_products ADD COLUMN starter boolean NOT NULL DEFAULT false;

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
    price_status, campaign_only, active, units_per_case, case_price, starter, image_url, gallery_urls
  )
  SELECT
    r.product_id, r.supplier, r.supplier_sku, r.upc, r.store_category, r.store_subcategory,
    r.drive_section, r.drive_subcategory, r.drive_segment, r.best_value_rank, r.is_recommended_pick,
    r.brand, r.product_name, r.unit_size, r.product_url, r.fanpact_price, r.retail_price,
    r.savings_per_unit, r.show_savings, r.contribution_per_unit, r.child_share_per_unit,
    r.team_share_per_unit, r.rec_qty, r.rec_qty_basis, r.audience, r.seasonal, r.size_variant,
    r.price_status, r.campaign_only, r.active, r.units_per_case, r.case_price,
    COALESCE(r.starter, false), r.image_url,
    ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(r.gallery_urls) = 'array' THEN r.gallery_urls ELSE '[]'::jsonb END))
  FROM jsonb_to_recordset(_rows) AS r(
    product_id text, supplier text, supplier_sku text, upc text, store_category text,
    store_subcategory text, drive_section text, drive_subcategory text, drive_segment text,
    best_value_rank integer, is_recommended_pick boolean, brand text, product_name text,
    unit_size text, product_url text, fanpact_price numeric(10,2), retail_price numeric(10,2),
    savings_per_unit numeric(10,2), show_savings boolean, contribution_per_unit numeric(10,2),
    child_share_per_unit numeric(10,2), team_share_per_unit numeric(10,2), rec_qty integer,
    rec_qty_basis text, audience text, seasonal boolean, size_variant boolean,
    price_status text, campaign_only boolean, active boolean, units_per_case integer,
    case_price numeric(10,2), starter boolean, image_url text, gallery_urls jsonb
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
    starter = EXCLUDED.starter,
    image_url = COALESCE(
      EXCLUDED.image_url,
      CASE WHEN t.product_url = EXCLUDED.product_url THEN t.image_url END
    ),
    gallery_urls = CASE
      WHEN cardinality(EXCLUDED.gallery_urls) > 0 THEN EXCLUDED.gallery_urls
      WHEN t.product_url = EXCLUDED.product_url THEN t.gallery_urls
      ELSE '{}'::text[]
    END;

  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cg_replace_drive_products(jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_replace_drive_products(jsonb) TO service_role;