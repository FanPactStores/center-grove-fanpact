ALTER TABLE public.cg_drive_lists ADD COLUMN cart jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.cg_drive_lists_tidy()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF jsonb_typeof(NEW.items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'cg_drive_lists.items must be a list';
  END IF;
  IF jsonb_typeof(NEW.cart) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'cg_drive_lists.cart must be a list';
  END IF;
  IF jsonb_typeof(NEW.household) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'cg_drive_lists.household must be an object';
  END IF;
  IF jsonb_array_length(NEW.items) > 500 OR jsonb_array_length(NEW.cart) > 500 THEN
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

  NEW.cart := COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'product_id', p.product_id,
        'qty', LEAST(GREATEST((e.item->>'qty')::integer, p.min_qty), 99)
      ) ORDER BY e.ord
    )
    FROM (
      SELECT DISTINCT ON (i.item->>'product_id') i.item, i.ord
      FROM jsonb_array_elements(NEW.cart) WITH ORDINALITY AS i(item, ord)
      ORDER BY i.item->>'product_id', i.ord
    ) e
    JOIN public.cg_drive_products p
      ON p.product_id = e.item->>'product_id' AND p.active = true
  ), '[]'::jsonb);

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;