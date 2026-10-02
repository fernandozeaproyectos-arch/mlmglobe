CREATE TABLE public.company_verification_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  master_id integer,
  run_id text NOT NULL,
  requested_url text,
  final_url text,
  outcome text NOT NULL CHECK (outcome IN ('A','B','C')),
  reason_code text NOT NULL,
  page_title text,
  matched_signal text,
  proof_source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  publication_blockers text[],
  publication_eligible boolean NOT NULL DEFAULT false,
  retry_after timestamptz,
  actor_type text NOT NULL CHECK (actor_type IN ('human','automated')),
  authorized_by uuid REFERENCES public.profiles(id),
  checked_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX company_verification_attempts_company ON public.company_verification_attempts (company_id, checked_at DESC);
CREATE UNIQUE INDEX company_verification_attempts_run ON public.company_verification_attempts (company_id, run_id);
GRANT SELECT ON public.company_verification_attempts TO authenticated;
GRANT ALL ON public.company_verification_attempts TO service_role;
ALTER TABLE public.company_verification_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read verification attempts" ON public.company_verification_attempts
  FOR SELECT TO authenticated USING (private.has_active_role(auth.uid(), ARRAY['admin']::public.user_role[]));
CREATE TRIGGER company_verification_attempts_append_only BEFORE UPDATE OR DELETE ON public.company_verification_attempts
  FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();

-- Records one automated verification. On a pass it verifies the domain, records the official page,
-- links trade_name, and runs the real publication check. Never touches is_public.
CREATE OR REPLACE FUNCTION public.record_company_verification(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cid uuid := (p->>'company_id')::uuid;
  run text := p->>'run_id';
  auth_by uuid := (p->>'authorized_by')::uuid;
  passed boolean := coalesce((p->>'passed')::boolean, false);
  dom text := lower(p->>'domain');
  final_url text := public.normalize_url(p->>'final_url');
  host text; src_id uuid; blk text[]; outc text; note text; mid integer; was_public boolean;
BEGIN
  IF NOT public.is_privileged_context() THEN RAISE EXCEPTION 'automated system only' USING ERRCODE = '42501'; END IF;
  IF NOT private.has_active_role(auth_by, ARRAY['admin']::public.user_role[]) THEN RAISE EXCEPTION 'authorizer must be an active admin'; END IF;
  IF run IS NULL OR length(run) < 3 THEN RAISE EXCEPTION 'run_id required'; END IF;
  SELECT is_public INTO was_public FROM public.companies WHERE id = cid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company not found'; END IF;
  SELECT (raw->>'Canonical ID')::integer INTO mid FROM public.company_import_records WHERE company_id = cid LIMIT 1;
  note := format('Automated verification system, run %s, authorized by admin %s.', run, auth_by);

  IF passed THEN
    host := public.normalize_hostname(final_url);
    IF final_url IS NULL OR dom IS NULL OR NOT (host = dom OR host LIKE '%.' || dom) THEN
      RAISE EXCEPTION 'final URL is outside the official domain';
    END IF;
    IF EXISTS (SELECT 1 FROM public.company_domains WHERE normalized_domain = dom AND company_id <> cid) THEN
      RAISE EXCEPTION 'domain belongs to another company';
    END IF;
    IF EXISTS (SELECT 1 FROM public.company_domains WHERE company_id = cid AND normalized_domain = dom AND status = 'rejected') THEN
      RAISE EXCEPTION 'domain was rejected by a reviewer';
    END IF;
    INSERT INTO public.company_domains (company_id, normalized_domain, domain_type, status, evidence_url, verified_at, verified_by, internal_notes)
    VALUES (cid, dom, 'corporate', 'verified', final_url, now(), auth_by, note)
    ON CONFLICT (company_id, normalized_domain) DO UPDATE
      SET status = 'verified', evidence_url = coalesce(company_domains.evidence_url, EXCLUDED.evidence_url),
          verified_at = coalesce(company_domains.verified_at, now()), verified_by = coalesce(company_domains.verified_by, auth_by),
          internal_notes = coalesce(company_domains.internal_notes || ' ', '') || note
      WHERE company_domains.status <> 'verified';
    SELECT id INTO src_id FROM public.sources WHERE url = final_url;
    IF src_id IS NULL THEN
      INSERT INTO public.sources (company_id, url, normalized_hostname, publication_name, source_title, source_type, tier,
        retrieved_date, source_language, verification_status, verified_by, verified_at, internal_notes)
      VALUES (cid, final_url, host, left(coalesce(p->>'publication_name', host), 200), left(p->>'page_title', 300), 'official_site', 'tier_b',
        current_date, 'und', 'verified', auth_by, now(), note)
      RETURNING id INTO src_id;
    ELSIF NOT EXISTS (SELECT 1 FROM public.sources WHERE id = src_id AND source_type = 'official_site' AND company_id = cid AND verification_status = 'verified') THEN
      RAISE EXCEPTION 'existing source for this URL is not a verified official page of this company';
    END IF;
    INSERT INTO public.company_fact_sources (company_id, field_key, fact_value_id, source_id, note)
    VALUES (cid, 'trade_name', NULL, src_id, note)
    ON CONFLICT (company_id, field_key, source_id) WHERE fact_value_id IS NULL DO NOTHING;
  END IF;

  blk := public.company_publication_blockers(cid);
  outc := CASE WHEN passed AND cardinality(blk) = 0 THEN 'A' WHEN passed THEN 'B' ELSE coalesce(p->>'outcome', 'B') END;
  IF outc NOT IN ('B','C') AND NOT passed THEN outc := 'B'; END IF;
  INSERT INTO public.company_verification_attempts (company_id, master_id, run_id, requested_url, final_url, outcome, reason_code,
    page_title, matched_signal, proof_source_id, publication_blockers, publication_eligible, retry_after, actor_type, authorized_by, details)
  VALUES (cid, mid, run, p->>'requested_url', coalesce(final_url, p->>'final_url'), outc, coalesce(p->>'reason_code', CASE WHEN outc = 'A' THEN 'verified' ELSE 'blocked' END),
    left(p->>'page_title', 300), p->>'matched_signal', src_id, blk, cardinality(blk) = 0, (p->>'retry_after')::timestamptz,
    'automated', auth_by, coalesce(p->'details', '{}'::jsonb));
  IF (SELECT is_public FROM public.companies WHERE id = cid) IS DISTINCT FROM was_public THEN RAISE EXCEPTION 'visibility must not change'; END IF;
  RETURN jsonb_build_object('outcome', outc, 'blockers', blk, 'source_id', src_id);
END $$;
REVOKE ALL ON FUNCTION public.record_company_verification(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_company_verification(jsonb) TO service_role;