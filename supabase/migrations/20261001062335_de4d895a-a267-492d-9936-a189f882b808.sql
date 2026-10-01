ALTER TYPE public.response_status ADD VALUE IF NOT EXISTS 'not_required';
ALTER TYPE public.response_status ADD VALUE IF NOT EXISTS 'satisfied_by_existing_company_statement';

ALTER TABLE public.article_responses DROP CONSTRAINT article_responses_one_subject;
ALTER TABLE public.article_responses ADD CONSTRAINT article_responses_one_subject CHECK (
  num_nonnulls(company_id, person_id) = 1
  OR (response_status::text = 'not_required' AND company_id IS NULL AND person_id IS NULL));

-- Validation for the two documented-exemption statuses (editor/admin only, immutable once recorded).
CREATE OR REPLACE FUNCTION private.check_response_exemption(r public.article_responses)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a public.articles; s public.sources; v_role public.user_role := private.current_user_role();
BEGIN
  IF v_role IS NULL OR v_role::text NOT IN ('admin','editor') THEN
    RAISE EXCEPTION '% may only be recorded by an editor or admin', r.response_status USING ERRCODE='42501'; END IF;
  IF r.origin <> 'manual' THEN RAISE EXCEPTION '% must be a manual editorial record', r.response_status; END IF;
  IF length(btrim(coalesce(r.internal_notes,''))) < 15 THEN
    RAISE EXCEPTION '% requires a written justification (internal_notes)', r.response_status; END IF;
  SELECT * INTO a FROM public.articles WHERE id = r.article_id;
  IF r.response_status::text = 'not_required' THEN
    IF r.company_id IS NOT NULL OR r.person_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = r.article_id)
       OR EXISTS (SELECT 1 FROM public.article_people WHERE article_id = r.article_id) THEN
      RAISE EXCEPTION 'not_required is rejected: the article has a related company or person'; END IF;
    IF NOT (a.format::text = 'analysis' OR a.nature::text = 'editorial') THEN
      RAISE EXCEPTION 'not_required is only for general editorial, analysis or resource content'; END IF;
  ELSE
    IF r.company_id IS NULL OR r.person_id IS NOT NULL
       OR NOT EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = r.article_id AND company_id = r.company_id) THEN
      RAISE EXCEPTION 'satisfied_by_existing_company_statement needs a company related to the article'; END IF;
    SELECT * INTO s FROM public.sources WHERE id = r.source_id;
    IF s.id IS NULL OR s.id IS DISTINCT FROM a.primary_source_id OR s.verification_status::text <> 'verified'
       OR s.source_type::text <> 'company_statement' OR s.company_id IS DISTINCT FROM r.company_id THEN
      RAISE EXCEPTION 'satisfied_by_existing_company_statement is rejected: the primary source must be a verified company_statement of the same company'; END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.check_response_exemption(public.article_responses) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE d text := pg_get_functiondef('private.tg_article_responses_workflow'::regproc);
BEGIN
  d := replace(d, $x$BEGIN
  IF TG_OP = 'INSERT' THEN$x$, $x$BEGIN
  IF TG_OP = 'UPDATE' AND OLD.response_status::text IN ('not_required','satisfied_by_existing_company_statement') THEN
    RAISE EXCEPTION 'documented response exemptions are immutable; delete and re-record instead';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.response_status::text IN ('not_required','satisfied_by_existing_company_statement') THEN
    PERFORM private.check_response_exemption(NEW);
    NEW.requested_at := NULL; NEW.received_at := NULL; NEW.contact_method := NULL; NEW.contact_name := NULL; NEW.contact_address := NULL;
    NEW.wait_override_reason := NULL; NEW.wait_override_by := NULL; NEW.wait_override_at := NULL; NEW.searched_locations := NULL;
    PERFORM private.log_event('RESPONSE_EXEMPTION', NEW.article_id, NULL, jsonb_build_object(
      'response_id', NEW.id, 'status', NEW.response_status, 'company_id', NEW.company_id, 'source_id', NEW.source_id, 'justification', NEW.internal_notes));
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN$x$);
  IF d NOT LIKE '%check_response_exemption%' THEN RAISE EXCEPTION 'workflow patch failed'; END IF;
  EXECUTE d;

  d := pg_get_functiondef('public.article_publication_blockers'::regproc);
  d := replace(d, $x$    IF NOT EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id AND response_required)
       AND NOT EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id AND response_required) THEN$x$,
  $x$    IF NOT EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id AND response_required)
       AND NOT EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id AND response_required)
       AND NOT (EXISTS (SELECT 1 FROM public.article_responses r WHERE r.article_id = p_article_id AND r.response_status::text = 'not_required')
                AND NOT EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id)
                AND NOT EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id)) THEN$x$);
  d := replace(d, $x$  RETURN b;
END$x$, $x$  IF EXISTS (SELECT 1 FROM public.article_responses r LEFT JOIN public.sources s ON s.id = r.source_id
             WHERE r.article_id = p_article_id AND r.response_status::text = 'satisfied_by_existing_company_statement'
               AND (s.id IS DISTINCT FROM a.primary_source_id OR s.verification_status <> 'verified' OR s.company_id IS DISTINCT FROM r.company_id)) THEN
    b := array_append(b, 'company_statement_response_invalid'::text); END IF;
  IF EXISTS (SELECT 1 FROM public.article_responses r WHERE r.article_id = p_article_id AND r.response_status::text = 'not_required')
     AND (EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id)
          OR EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id)) THEN
    b := array_append(b, 'not_required_with_subject'::text); END IF;
  RETURN b;
END$x$);
  IF d NOT LIKE '%not_required_with_subject%' OR d NOT LIKE '%AND NOT (EXISTS%' THEN RAISE EXCEPTION 'blocker patch failed'; END IF;
  EXECUTE d;
END $do$;