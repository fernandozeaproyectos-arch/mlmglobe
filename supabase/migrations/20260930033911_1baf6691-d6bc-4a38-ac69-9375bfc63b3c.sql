REVOKE SELECT ON public.public_company_facts, public.public_company_fact_evidence, public.public_company_domains, public.public_company_markets, public.public_company_people FROM anon;

CREATE OR REPLACE FUNCTION public.company_related(p_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM public.public_companies WHERE slug = p_slug) THEN NULL ELSE jsonb_build_object(
    'facts', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.display_order) FROM (SELECT * FROM public.public_company_facts WHERE company_slug = p_slug LIMIT 100) x), '[]'),
    'evidence', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT * FROM public.public_company_fact_evidence WHERE company_slug = p_slug LIMIT 100) x), '[]'),
    'domains', coalesce((SELECT jsonb_agg(jsonb_build_object('normalized_domain', x.normalized_domain, 'domain_type', x.domain_type)) FROM (SELECT * FROM public.public_company_domains WHERE company_slug = p_slug LIMIT 50) x), '[]'),
    'markets', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.name_en) FROM (SELECT * FROM public.public_company_markets WHERE company_slug = p_slug LIMIT 250) x), '[]'),
    'people', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT * FROM public.public_company_people WHERE company_slug = p_slug LIMIT 100) x), '[]')) END
$$;

CREATE OR REPLACE FUNCTION public.person_companies(p_person_slug text)
RETURNS SETOF public.public_company_people LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.public_company_people WHERE person_slug = p_person_slug LIMIT 50
$$;

CREATE OR REPLACE FUNCTION public.market_countries()
RETURNS TABLE(iso_code text, name_en text, name_es text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT m.iso_code::text, m.name_en::text, m.name_es::text FROM public.public_company_markets m
$$;

CREATE OR REPLACE FUNCTION public.market_companies(p_iso text)
RETURNS SETOF public.public_company_markets LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.public_company_markets WHERE iso_code = p_iso ORDER BY company_slug LIMIT 100
$$;

REVOKE ALL ON FUNCTION public.company_related(text), public.person_companies(text), public.market_countries(), public.market_companies(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_related(text), public.person_companies(text), public.market_countries(), public.market_companies(text) TO anon, authenticated, service_role;