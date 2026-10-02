CREATE OR REPLACE FUNCTION public.admin_verification_queue(p_state text DEFAULT 'actionable'::text, p_visibility text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_blocker text DEFAULT NULL::text, p_retry text DEFAULT NULL::text, p_run text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_page integer DEFAULT 1)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r jsonb; s jsonb;
BEGIN
  IF NOT private.has_active_role(auth.uid(), ARRAY['admin']::user_role[]) THEN RAISE EXCEPTION 'forbidden'; END IF;
  WITH last AS (
    SELECT DISTINCT ON (company_id) * FROM company_verification_attempts ORDER BY company_id, checked_at DESC
  ), base AS (
    SELECT c.id, coalesce(c.trade_name, c.legal_name) AS name, c.slug, c.is_public, c.external_id::text AS master_id,
      ir.raw->>'Editorial Priority Tier' AS priority, ir.publication_eligibility::text AS blocker,
      l.outcome::text AS outcome, l.reason_code, l.run_id::text AS run_id, l.checked_at, l.retry_after, l.publication_eligible, l.requested_url, l.final_url, l.actor_type,
      coalesce(l.final_url, ir.raw->>'Official Website') AS website
    FROM companies c
    LEFT JOIN LATERAL (SELECT * FROM company_import_records x WHERE x.company_id = c.id ORDER BY x.created_at DESC LIMIT 1) ir ON true
    LEFT JOIN last l ON l.company_id = c.id
  ), f AS (
    SELECT * FROM base WHERE
      (p_state IS NULL OR p_state = 'all'
        OR (p_state = 'actionable' AND (outcome IN ('B','C') OR (outcome = 'A' AND NOT is_public)))
        OR (p_state = 'eligible_hidden' AND outcome = 'A' AND publication_eligible AND NOT is_public)
        OR (p_state = 'none' AND outcome IS NULL) OR p_state = outcome)
      AND (p_visibility IS NULL OR (p_visibility = 'public') = is_public)
      AND (p_priority IS NULL OR priority = p_priority)
      AND (p_blocker IS NULL OR blocker = p_blocker)
      AND (p_retry IS NULL OR (p_retry = 'waiting' AND retry_after > now()) OR (p_retry = 'ready' AND retry_after <= now()))
      AND (p_run IS NULL OR run_id = p_run)
      AND (p_q IS NULL OR name ILIKE '%' || p_q || '%' OR master_id ILIKE '%' || p_q || '%')
  )
  SELECT jsonb_build_object('total', (SELECT count(*) FROM f), 'rows', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM (
    SELECT * FROM f ORDER BY CASE outcome WHEN 'B' THEN 1 WHEN 'C' THEN 2 WHEN 'A' THEN CASE WHEN is_public THEN 5 ELSE 3 END ELSE 6 END,
      (retry_after <= now()) DESC NULLS LAST, name LIMIT 50 OFFSET (greatest(p_page,1) - 1) * 50) p), '[]'::jsonb)) INTO r;
  WITH last AS (SELECT DISTINCT ON (company_id) company_id, outcome::text AS outcome, retry_after, publication_eligible FROM company_verification_attempts ORDER BY company_id, checked_at DESC)
  SELECT jsonb_build_object('total', count(*), 'public', count(*) FILTER (WHERE c.is_public), 'hidden', count(*) FILTER (WHERE NOT c.is_public),
    'a', count(*) FILTER (WHERE l.outcome = 'A'), 'b', count(*) FILTER (WHERE l.outcome = 'B'), 'c', count(*) FILTER (WHERE l.outcome = 'C'),
    'none', count(*) FILTER (WHERE l.outcome IS NULL), 'retry_waiting', count(*) FILTER (WHERE l.retry_after > now()),
    'eligible_hidden', count(*) FILTER (WHERE l.outcome = 'A' AND l.publication_eligible AND NOT c.is_public),
    'runs', (SELECT jsonb_agg(DISTINCT run_id::text) FROM company_verification_attempts),
    'priorities', (SELECT jsonb_agg(DISTINCT raw->>'Editorial Priority Tier') FROM company_import_records WHERE raw->>'Editorial Priority Tier' IS NOT NULL))
  INTO s FROM companies c LEFT JOIN last l ON l.company_id = c.id;
  RETURN r || jsonb_build_object('summary', s);
END $function$;