DROP FUNCTION IF EXISTS public.company_directory(integer, text);
CREATE FUNCTION public.company_directory(p_page integer DEFAULT 1, p_letter text DEFAULT NULL::text, p_q text DEFAULT NULL::text)
 RETURNS TABLE(slug text, legal_name text, trade_name text, category text, origin_country_iso text, status text, total bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH q AS (SELECT nullif(regexp_replace(lower(trim(coalesce(left(p_q,100),''))), '\s+', ' ', 'g'), '') AS t),
  f AS (SELECT v.* FROM public.public_companies v, q
    WHERE (p_letter IS NULL OR p_letter = '#' OR lower(coalesce(v.trade_name, v.legal_name)) LIKE lower(left(p_letter,1)) || '%')
      AND (q.t IS NULL
        OR regexp_replace(lower(coalesce(v.trade_name,'')), '\s+', ' ', 'g') LIKE '%' || replace(replace(q.t,'%','\%'),'_','\_') || '%'
        OR regexp_replace(lower(coalesce(v.legal_name,'')), '\s+', ' ', 'g') LIKE '%' || replace(replace(q.t,'%','\%'),'_','\_') || '%'))
  SELECT f.slug, f.legal_name, f.trade_name, f.category, f.origin_country_iso, f.status, count(*) OVER ()
  FROM f ORDER BY lower(coalesce(f.trade_name, f.legal_name)), f.slug
  LIMIT 24 OFFSET (greatest(least(coalesce(p_page,1), 500), 1) - 1) * 24
$function$;
GRANT EXECUTE ON FUNCTION public.company_directory(integer, text, text) TO anon, authenticated, service_role;