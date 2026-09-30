REVOKE SELECT ON public.public_companies FROM anon;

CREATE OR REPLACE FUNCTION public.company_directory(p_page integer DEFAULT 1, p_letter text DEFAULT NULL)
RETURNS TABLE(slug text, legal_name text, trade_name text, category text, origin_country_iso text, status text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH f AS (SELECT v.* FROM public.public_companies v
    WHERE p_letter IS NULL OR p_letter = '#' OR lower(coalesce(v.trade_name, v.legal_name)) LIKE lower(left(p_letter,1)) || '%')
  SELECT f.slug, f.legal_name, f.trade_name, f.category, f.origin_country_iso, f.status, count(*) OVER ()
  FROM f ORDER BY lower(coalesce(f.trade_name, f.legal_name)), f.slug
  LIMIT 24 OFFSET (greatest(least(coalesce(p_page,1), 500), 1) - 1) * 24
$$;

CREATE OR REPLACE FUNCTION public.company_search(p_q text)
RETURNS TABLE(slug text, legal_name text, trade_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.slug, v.legal_name, v.trade_name FROM public.public_companies v
  WHERE length(coalesce(p_q,'')) >= 2
    AND (v.legal_name ILIKE '%' || left(p_q,80) || '%' OR v.trade_name ILIKE '%' || left(p_q,80) || '%')
  ORDER BY lower(coalesce(v.trade_name, v.legal_name)) LIMIT 20
$$;

CREATE OR REPLACE FUNCTION public.company_profile(p_slug text)
RETURNS SETOF public.public_companies
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.* FROM public.public_companies v WHERE v.slug = p_slug LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.company_names(p_slugs text[])
RETURNS TABLE(slug text, legal_name text, trade_name text, category text, origin_country_iso text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.slug, v.legal_name, v.trade_name, v.category, v.origin_country_iso FROM public.public_companies v
  WHERE v.slug = ANY (p_slugs[1:24]) LIMIT 24
$$;

REVOKE ALL ON FUNCTION public.company_directory(integer,text), public.company_search(text), public.company_profile(text), public.company_names(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_directory(integer,text), public.company_search(text), public.company_profile(text), public.company_names(text[]) TO anon, authenticated, service_role;