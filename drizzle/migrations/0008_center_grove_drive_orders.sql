CREATE TABLE public.cg_drive_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE DEFAULT ('CGD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  user_id uuid NOT NULL,
  customer_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'ready_for_pickup', 'picked_up', 'cancelled')),
  order_type text NOT NULL DEFAULT 'drive' CHECK (order_type = 'drive'),
  drive_quarter text NOT NULL DEFAULT '2027-Q1' CHECK (drive_quarter = '2027-Q1'),
  designee_type text NOT NULL CHECK (designee_type IN ('alliance', 'program', 'team', 'child')),
  designee_id text,
  designee_name text NOT NULL,
  child_id uuid,
  child_first_name text,
  child_program_slug text,
  child_team_slug text,
  child_team_name text,
  team_stripe_account_id text,
  subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  tax numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  fee numeric(12,2) NOT NULL CHECK (fee >= 0),
  total numeric(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  contribution_total numeric(12,2) NOT NULL CHECK (contribution_total >= 0),
  child_contribution numeric(12,2) NOT NULL DEFAULT 0 CHECK (child_contribution >= 0),
  team_contribution numeric(12,2) NOT NULL DEFAULT 0 CHECK (team_contribution >= 0),
  designee_contribution numeric(12,2) NOT NULL DEFAULT 0 CHECK (designee_contribution >= 0),
  stripe_checkout_session_id text UNIQUE,
  stripe_payment_intent_id text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.cg_drive_orders FROM anon, authenticated;
GRANT SELECT (id, order_number, user_id, status, order_type, drive_quarter, designee_type, designee_id, designee_name, child_id, child_first_name, child_program_slug, child_team_slug, child_team_name, subtotal, tax, fee, total, contribution_total, child_contribution, team_contribution, designee_contribution, stripe_checkout_session_id, paid_at, created_at, updated_at) ON public.cg_drive_orders TO authenticated;
GRANT ALL ON public.cg_drive_orders TO service_role;
ALTER TABLE public.cg_drive_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Families read their own drive orders" ON public.cg_drive_orders FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE INDEX cg_drive_orders_user_created_idx ON public.cg_drive_orders (user_id, created_at DESC);

CREATE TABLE public.cg_drive_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.cg_drive_orders(id) ON DELETE CASCADE,
  product_id text NOT NULL,
  brand text NOT NULL,
  product_name text NOT NULL,
  unit_size text NOT NULL DEFAULT '',
  drive_section text NOT NULL,
  image_url text,
  qty integer NOT NULL CHECK (qty > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  line_subtotal numeric(12,2) NOT NULL CHECK (line_subtotal >= 0),
  contribution_per_unit numeric(12,2) NOT NULL CHECK (contribution_per_unit >= 0),
  child_share_per_unit numeric(12,2) NOT NULL CHECK (child_share_per_unit >= 0),
  team_share_per_unit numeric(12,2) NOT NULL CHECK (team_share_per_unit >= 0),
  contribution_total numeric(12,2) NOT NULL CHECK (contribution_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.cg_drive_order_items FROM anon, authenticated;
GRANT SELECT ON public.cg_drive_order_items TO authenticated;
GRANT ALL ON public.cg_drive_order_items TO service_role;
ALTER TABLE public.cg_drive_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Families read their own drive order items" ON public.cg_drive_order_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.cg_drive_orders o WHERE o.id = order_id AND o.user_id = (select auth.uid())));
CREATE INDEX cg_drive_order_items_order_idx ON public.cg_drive_order_items (order_id);

CREATE TABLE public.cg_drive_stripe_prices (
  price_key text PRIMARY KEY,
  stripe_product_id text NOT NULL,
  stripe_price_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.cg_drive_stripe_prices FROM anon, authenticated;
GRANT ALL ON public.cg_drive_stripe_prices TO service_role;
ALTER TABLE public.cg_drive_stripe_prices ENABLE ROW LEVEL SECURITY;
