DO $$ BEGIN
  EXECUTE replace(pg_get_functiondef('public.record_company_verification(jsonb)'::regprocedure),
    'ON CONFLICT (company_id, normalized_domain) DO UPDATE', 'ON CONFLICT (normalized_domain) DO UPDATE');
END $$;
REVOKE ALL ON FUNCTION public.record_company_verification(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_company_verification(jsonb) TO service_role;