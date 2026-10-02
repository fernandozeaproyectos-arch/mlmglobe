CREATE OR REPLACE FUNCTION public.verification_candidates(p_limit integer)
 RETURNS TABLE(company_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH last AS (SELECT DISTINCT ON (company_id) company_id, outcome::text AS outcome, retry_after FROM company_verification_attempts ORDER BY company_id, checked_at DESC)
  SELECT c.id FROM companies c
  LEFT JOIN last l ON l.company_id = c.id
  LEFT JOIN LATERAL (SELECT raw FROM company_import_records x WHERE x.company_id = c.id ORDER BY x.created_at DESC LIMIT 1) ir ON true
  LEFT JOIN countries co ON co.id = c.origin_country_id
  WHERE l.company_id IS NULL OR (l.outcome = 'B' AND (l.retry_after IS NULL OR l.retry_after <= now()))
  ORDER BY c.is_public ASC,
    CASE ir.raw->>'Editorial Priority Tier' WHEN 'CORE' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END,
    (co.iso_code = 'MX') DESC NULLS LAST,
    (co.iso_code IN ('AR','BO','BR','CL','CO','CR','DO','EC','GT','HN','NI','PA','PE','PR','PY','SV','UY','VE')) DESC NULLS LAST,
    EXISTS (SELECT 1 FROM article_companies ac WHERE ac.company_id = c.id) DESC,
    (c.status::text = 'active') DESC,
    (coalesce(ir.raw->>'Official Website','') <> '') DESC, c.id
  LIMIT p_limit;
$function$;