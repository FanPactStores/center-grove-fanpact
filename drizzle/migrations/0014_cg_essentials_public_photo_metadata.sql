CREATE OR REPLACE FUNCTION public.cg_essentials_photo_metadata()
RETURNS TABLE (
  product_id text, brand text, product_name text,
  drive_section text, drive_subcategory text, drive_segment text,
  is_recommended_pick boolean, best_value_rank integer, image_url text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.product_id, p.brand, p.product_name, p.drive_section,
         p.drive_subcategory, p.drive_segment, p.is_recommended_pick,
         p.best_value_rank, p.image_url
  FROM public.cg_drive_products p
  WHERE p.active = true
    AND p.drive_section IN ('Household', 'Body Care', 'Hair Care', 'Face & Skin', 'Health Care', 'Baby', 'Coffee & Tea')
    AND p.image_url LIKE '/%'
  ORDER BY p.product_id
  LIMIT 1000;
$$;
REVOKE ALL ON FUNCTION public.cg_essentials_photo_metadata() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cg_essentials_photo_metadata() TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.cg_essentials_photo_metadata() IS 'Public, read-only Center Grove tile photo metadata. No price, supplier, contribution, family or order data; underlying table access is unchanged.';