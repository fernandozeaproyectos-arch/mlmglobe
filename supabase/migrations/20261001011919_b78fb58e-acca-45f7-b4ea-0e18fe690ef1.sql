DO $$
DECLARE d text; o text[];
BEGIN
  SELECT pg_get_viewdef('public.global_revenue_preview'::regclass), reloptions INTO d, o FROM pg_class WHERE oid='public.global_revenue_preview'::regclass;
  d := replace(d, 'WHEN (NOT c.is_public) THEN ''company_not_public''::text', 'WHEN false THEN ''company_not_public''::text');
  IF position('WHEN false THEN' in d) = 0 THEN RAISE EXCEPTION 'pattern not found'; END IF;
  EXECUTE 'CREATE OR REPLACE VIEW public.global_revenue_preview' || CASE WHEN o IS NULL THEN '' ELSE ' WITH (' || array_to_string(o, ',') || ')' END || ' AS ' || d;
END $$;