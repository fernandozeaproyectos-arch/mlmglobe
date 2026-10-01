CREATE OR REPLACE FUNCTION public.company_directory(p_page integer DEFAULT 1, p_letter text DEFAULT NULL::text, p_q text DEFAULT NULL::text)
 RETURNS TABLE(slug text, legal_name text, trade_name text, category text, origin_country_iso text, status text, total bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH q AS (SELECT nullif(regexp_replace(lower(trim(coalesce(left(p_q,100),''))), '\s+', ' ', 'g'), '') AS t),
  n AS MATERIALIZED (
    SELECT c.id, c.slug,
      private.company_fact_public_value(c.id, 'legal_name') #>> '{}' AS legal_name,
      private.company_fact_public_value(c.id, 'trade_name') #>> '{}' AS trade_name
    FROM public.companies c WHERE c.is_public),
  f AS MATERIALIZED (
    SELECT n.*, count(*) OVER () AS total FROM n, q
    WHERE (p_letter IS NULL OR p_letter = '#' OR lower(coalesce(n.trade_name, n.legal_name)) LIKE lower(left(p_letter,1)) || '%')
      AND (q.t IS NULL
        OR position(q.t in regexp_replace(lower(coalesce(n.trade_name,'')), '\s+', ' ', 'g')) > 0
        OR position(q.t in regexp_replace(lower(coalesce(n.legal_name,'')), '\s+', ' ', 'g')) > 0)
    ORDER BY lower(coalesce(n.trade_name, n.legal_name)), n.slug
    LIMIT 24 OFFSET (greatest(least(coalesce(p_page,1), 500), 1) - 1) * 24)
  SELECT f.slug, f.legal_name, f.trade_name,
    private.company_fact_public_value(f.id, 'category') #>> '{}',
    private.company_fact_public_value(f.id, 'origin_country') #>> '{}',
    private.company_fact_public_value(f.id, 'status') #>> '{}',
    f.total
  FROM f ORDER BY lower(coalesce(f.trade_name, f.legal_name)), f.slug
$function$;