ALTER TABLE public.cg_drives
  ADD COLUMN counter_threshold numeric(12,2) NOT NULL DEFAULT 500 CHECK (counter_threshold >= 0),
  ADD COLUMN counter_include_demo boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.cg_drives.counter_threshold IS 'The public "raised this drive" amount stays hidden until the total reaches this many dollars.';
COMMENT ON COLUMN public.cg_drives.counter_include_demo IS 'Demonstrations only: count demo accounts'' paid orders in the public counter. Never used by reports or payouts.';