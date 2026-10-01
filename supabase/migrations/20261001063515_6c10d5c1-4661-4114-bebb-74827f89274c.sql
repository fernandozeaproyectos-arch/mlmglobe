DO $do$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('private.check_response_exemption(public.article_responses)'::regprocedure);
  d := replace(d, 'OR s.id IS DISTINCT FROM a.primary_source_id OR', 'OR NOT EXISTS (SELECT 1 FROM public.article_sources x WHERE x.article_id = r.article_id AND x.source_id = s.id AND x.role IN (''primary'',''supporting'')) OR');
  d := replace(d, 'the primary source must be a verified company_statement', 'the primary or supporting source must be a verified company_statement');
  IF d NOT LIKE '%x.role IN%' THEN RAISE EXCEPTION 'patch 1 failed'; END IF;
  EXECUTE d;
  d := pg_get_functiondef('public.article_publication_blockers'::regproc);
  d := replace(d, 'AND (s.id IS DISTINCT FROM a.primary_source_id OR', 'AND (s.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.article_sources x WHERE x.article_id = p_article_id AND x.source_id = s.id AND x.role IN (''primary'',''supporting'')) OR s.source_type <> ''company_statement'' OR');
  IF d NOT LIKE '%s.source_type <> ''company_statement'' OR%' THEN RAISE EXCEPTION 'patch 2 failed'; END IF;
  EXECUTE d;
END $do$;