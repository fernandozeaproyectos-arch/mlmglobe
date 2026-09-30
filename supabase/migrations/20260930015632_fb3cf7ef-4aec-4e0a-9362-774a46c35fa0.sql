CREATE TABLE public.company_import_staging (id bigserial PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('company','alias','source')), j jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.company_import_staging TO authenticated;
GRANT ALL ON public.company_import_staging TO service_role;
ALTER TABLE public.company_import_staging ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_import_staging_read ON public.company_import_staging FOR SELECT TO authenticated USING (private.role_in('{admin,editor}'::user_role[]));