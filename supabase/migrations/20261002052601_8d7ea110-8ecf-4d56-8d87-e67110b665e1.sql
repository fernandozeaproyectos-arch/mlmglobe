CREATE OR REPLACE FUNCTION public.verification_c_subreason(p_reason text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN p_reason LIKE 'C\_%' THEN p_reason
    WHEN p_reason = 'hold_publication' THEN 'C_HOLD_PUBLICATION'
    WHEN p_reason IN ('editor_review_required','needs_review') THEN 'C_EDITORIAL_REVIEW'
    WHEN p_reason = 'sales_model_unresolved' THEN 'C_SALES_MODEL_REVIEW'
    WHEN p_reason IN ('identity_ambiguous','external_redirect') THEN 'C_IDENTITY_LEGAL_NAME_REVIEW'
    WHEN p_reason ~ '(acquir|merg)' THEN 'C_ACQUIRED_MERGED_REVIEW'
    WHEN p_reason ~ '(clos|inactiv)' THEN 'C_CLOSED_INACTIVE_REVIEW'
    WHEN p_reason ~ '(suspend|watch)' THEN 'C_WATCH_SUSPENDED'
    WHEN p_reason ~ 'histor' THEN 'C_HISTORICAL_REVIEW'
    WHEN p_reason ~ 'status' THEN 'C_OPERATING_STATUS_REVIEW'
    ELSE 'C_OTHER_REVIEW' END $$;

CREATE OR REPLACE FUNCTION public.verification_candidates(p_limit integer)
 RETURNS TABLE(company_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH last AS (SELECT DISTINCT ON (company_id) company_id, outcome::text AS outcome, retry_after FROM company_verification_attempts ORDER BY company_id, checked_at DESC)
  SELECT c.id FROM companies c
  LEFT JOIN last l ON l.company_id = c.id
  LEFT JOIN LATERAL (SELECT raw FROM company_import_records x WHERE x.company_id = c.id ORDER BY x.created_at DESC LIMIT 1) ir ON true
  LEFT JOIN countries co ON co.id = c.origin_country_id
  WHERE l.company_id IS NULL OR (l.outcome = 'B' AND l.retry_after IS NOT NULL AND l.retry_after <= now())
  ORDER BY c.is_public ASC,
    CASE ir.raw->>'Editorial Priority Tier' WHEN 'CORE' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END,
    (co.iso_code = 'MX') DESC NULLS LAST,
    (co.iso_code IN ('AR','BO','BR','CL','CO','CR','DO','EC','GT','HN','NI','PA','PE','PR','PY','SV','UY','VE')) DESC NULLS LAST,
    EXISTS (SELECT 1 FROM article_companies ac WHERE ac.company_id = c.id) DESC,
    (c.status::text = 'active') DESC,
    (coalesce(ir.raw->>'Official Website','') <> '') DESC, c.id
  LIMIT p_limit;
$function$;

DROP FUNCTION public.admin_verification_queue(text,text,text,text,text,text,text,integer);
CREATE FUNCTION public.admin_verification_queue(p_state text DEFAULT 'actionable', p_visibility text DEFAULT NULL, p_priority text DEFAULT NULL, p_blocker text DEFAULT NULL, p_retry text DEFAULT NULL, p_run text DEFAULT NULL, p_q text DEFAULT NULL, p_page integer DEFAULT 1, p_sub text DEFAULT NULL)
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
      l.outcome::text AS outcome, l.reason_code, CASE WHEN l.outcome::text = 'C' THEN verification_c_subreason(l.reason_code) END AS c_subreason,
      l.run_id::text AS run_id, l.checked_at, l.retry_after, l.publication_eligible, l.requested_url, l.final_url, l.actor_type,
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
      AND (p_sub IS NULL OR c_subreason = p_sub)
      AND (p_q IS NULL OR name ILIKE '%' || p_q || '%' OR master_id ILIKE '%' || p_q || '%')
  )
  SELECT jsonb_build_object('total', (SELECT count(*) FROM f), 'rows', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM (
    SELECT * FROM f ORDER BY CASE outcome WHEN 'B' THEN 1 WHEN 'C' THEN 2 WHEN 'A' THEN CASE WHEN is_public THEN 5 ELSE 3 END ELSE 6 END,
      (retry_after <= now()) DESC NULLS LAST, name LIMIT 50 OFFSET (greatest(p_page,1) - 1) * 50) p), '[]'::jsonb)) INTO r;
  WITH last AS (SELECT DISTINCT ON (company_id) company_id, outcome::text AS outcome, reason_code, retry_after, publication_eligible FROM company_verification_attempts ORDER BY company_id, checked_at DESC)
  SELECT jsonb_build_object('total', count(*), 'public', count(*) FILTER (WHERE c.is_public), 'hidden', count(*) FILTER (WHERE NOT c.is_public),
    'a', count(*) FILTER (WHERE l.outcome = 'A'), 'b', count(*) FILTER (WHERE l.outcome = 'B'), 'c', count(*) FILTER (WHERE l.outcome = 'C'),
    'none', count(*) FILTER (WHERE l.outcome IS NULL), 'retry_waiting', count(*) FILTER (WHERE l.retry_after > now()),
    'eligible_hidden', count(*) FILTER (WHERE l.outcome = 'A' AND l.publication_eligible AND NOT c.is_public),
    'c_sub', (SELECT jsonb_object_agg(k, n) FROM (SELECT verification_c_subreason(l2.reason_code) k, count(*) n FROM last l2 WHERE l2.outcome = 'C' GROUP BY 1) z),
    'runs', (SELECT jsonb_agg(DISTINCT run_id::text) FROM company_verification_attempts),
    'priorities', (SELECT jsonb_agg(DISTINCT raw->>'Editorial Priority Tier') FROM company_import_records WHERE raw->>'Editorial Priority Tier' IS NOT NULL))
  INTO s FROM companies c LEFT JOIN last l ON l.company_id = c.id;
  RETURN r || jsonb_build_object('summary', s);
END $function$;
REVOKE ALL ON FUNCTION public.admin_verification_queue(text,text,text,text,text,text,text,integer,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verification_queue(text,text,text,text,text,text,text,integer,text) TO authenticated;