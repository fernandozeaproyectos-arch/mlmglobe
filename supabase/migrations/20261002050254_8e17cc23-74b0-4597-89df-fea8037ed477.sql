CREATE TABLE public.company_verification_scheduler (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  paused boolean NOT NULL DEFAULT true,
  lease_until timestamptz,
  lease_holder text,
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.company_verification_scheduler (id) VALUES (1);
GRANT SELECT, UPDATE ON public.company_verification_scheduler TO authenticated;
GRANT ALL ON public.company_verification_scheduler TO service_role;
ALTER TABLE public.company_verification_scheduler ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read scheduler" ON public.company_verification_scheduler FOR SELECT TO authenticated USING (private.has_active_role(auth.uid(), ARRAY['admin']::user_role[]));
CREATE POLICY "Admins pause/resume scheduler" ON public.company_verification_scheduler FOR UPDATE TO authenticated USING (private.has_active_role(auth.uid(), ARRAY['admin']::user_role[])) WITH CHECK (private.has_active_role(auth.uid(), ARRAY['admin']::user_role[]));
-- admins may only change paused/updated_by; lease columns are server-only
REVOKE UPDATE ON public.company_verification_scheduler FROM authenticated;
GRANT UPDATE (paused, updated_by, updated_at) ON public.company_verification_scheduler TO authenticated;

CREATE TABLE public.company_verification_runs (
  run_id text PRIMARY KEY,
  trigger text NOT NULL CHECK (trigger IN ('scheduled','manual')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text
);
GRANT SELECT ON public.company_verification_runs TO authenticated;
GRANT ALL ON public.company_verification_runs TO service_role;
ALTER TABLE public.company_verification_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read verification runs" ON public.company_verification_runs FOR SELECT TO authenticated USING (private.has_active_role(auth.uid(), ARRAY['admin']::user_role[]));

-- single-flight lease (server only)
CREATE OR REPLACE FUNCTION public.verification_acquire_lease(p_holder text, p_seconds int)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE company_verification_scheduler SET lease_until = now() + make_interval(secs => p_seconds), lease_holder = p_holder
  WHERE id = 1 AND (lease_until IS NULL OR lease_until < now()) RETURNING true;
$$;
CREATE OR REPLACE FUNCTION public.verification_release_lease(p_holder text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE company_verification_scheduler SET lease_until = NULL, lease_holder = NULL WHERE id = 1 AND lease_holder = p_holder;
$$;
-- unprocessed / retry-ready candidates in priority order (server only)
CREATE OR REPLACE FUNCTION public.verification_candidates(p_limit int)
RETURNS TABLE(company_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH last AS (SELECT DISTINCT ON (company_id) company_id, outcome::text AS outcome, retry_after FROM company_verification_attempts ORDER BY company_id, checked_at DESC)
  SELECT c.id FROM companies c
  LEFT JOIN last l ON l.company_id = c.id
  LEFT JOIN LATERAL (SELECT raw FROM company_import_records x WHERE x.company_id = c.id ORDER BY x.created_at DESC LIMIT 1) ir ON true
  LEFT JOIN countries co ON co.id = c.origin_country_id
  WHERE l.company_id IS NULL OR (l.outcome = 'B' AND (l.retry_after IS NULL OR l.retry_after <= now()))
  ORDER BY CASE ir.raw->>'Editorial Priority Tier' WHEN 'CORE' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END,
    (co.iso_code = 'MX') DESC NULLS LAST,
    (co.iso_code IN ('AR','BO','BR','CL','CO','CR','DO','EC','GT','HN','NI','PA','PE','PR','PY','SV','UY','VE')) DESC NULLS LAST,
    EXISTS (SELECT 1 FROM article_companies ac WHERE ac.company_id = c.id) DESC,
    (c.status::text = 'active') DESC,
    (coalesce(ir.raw->>'Official Website','') <> '') DESC, c.id
  LIMIT p_limit;
$$;
REVOKE ALL ON FUNCTION public.verification_acquire_lease(text,int), public.verification_release_lease(text), public.verification_candidates(int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verification_acquire_lease(text,int), public.verification_release_lease(text), public.verification_candidates(int) TO service_role;