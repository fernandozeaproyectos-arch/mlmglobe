-- 0016: public views apply explicit publication filters on flag columns.
-- Under security_invoker the caller needs SELECT on those flags. They are not
-- sensitive: RLS already limits anon to rows whose flags are all "published".
GRANT SELECT (active, is_public) ON public.authors TO anon;
GRANT SELECT (is_public) ON public.companies TO anon;
GRANT SELECT (status) ON public.company_domains TO anon;
GRANT SELECT (active) ON public.company_fact_fields TO anon;
GRANT SELECT (active, is_public) ON public.topics TO anon;
GRANT SELECT (is_public, workflow_state) ON public.glossary_terms TO anon;
GRANT SELECT (state) ON public.ranking_editions TO anon;