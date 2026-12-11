CREATE TABLE public.cg_drives (
  id text PRIMARY KEY,
  name text NOT NULL,
  opens_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL,
  pickup_estimate text NOT NULL,
  next_opens date,
  demo_phase text NOT NULL DEFAULT 'auto' CHECK (demo_phase IN ('auto','before','open','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.cg_drives FROM anon, authenticated;
GRANT ALL ON public.cg_drives TO service_role;
ALTER TABLE public.cg_drives ENABLE ROW LEVEL SECURITY;

INSERT INTO public.cg_drives (id, name, opens_at, closes_at, pickup_estimate, next_opens) VALUES
  ('2027-Q1', 'Quarterly Program Pantry Drive',
   timestamptz '2027-01-07 00:00 America/Chicago',
   timestamptz '2027-01-31 23:59 America/Chicago',
   'February 15', date '2027-04-07');

CREATE TABLE public.cg_drive_notify (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cg_drive_notify_email_key ON public.cg_drive_notify (lower(email));
REVOKE ALL ON public.cg_drive_notify FROM anon, authenticated;
GRANT ALL ON public.cg_drive_notify TO service_role;
ALTER TABLE public.cg_drive_notify ENABLE ROW LEVEL SECURITY;