-- Expand the existing half-hour newsroom across the full company catalog.
-- No source is invented or unpaused; a feed is registered only after a successful
-- bounded RSS/Atom fetch on that company's already-verified official domain.
CREATE TABLE IF NOT EXISTS public.company_feed_discovery (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  domain text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  feed_url text,
  last_error text,
  identity_signal text,
  PRIMARY KEY(company_id, domain)
);
ALTER TABLE public.company_feed_discovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_feed_discovery FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_feed_discovery TO service_role;

CREATE OR REPLACE FUNCTION public.company_feed_candidates(p_limit integer DEFAULT 6)
RETURNS TABLE(company_id uuid, domain text, start_url text, names text[], domain_verified boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, coalesce(site.domain,''), site.url, array_remove(ARRAY[c.trade_name,c.legal_name],NULL), coalesce(site.verified,false)
  FROM public.companies c
  LEFT JOIN LATERAL (
    SELECT candidate.domain,candidate.url,candidate.verified FROM (
      SELECT d.normalized_domain AS domain,'https://'||d.normalized_domain||'/' AS url,true AS verified,0 AS priority
      FROM public.company_domains d WHERE d.company_id=c.id AND d.status='verified'
      UNION ALL
      SELECT public.normalize_hostname(s.url),regexp_replace(s.url,'^http:','https:'),false,1
      FROM public.company_sources s WHERE s.company_id=c.id AND s.source_role='OFFICIAL_COMPANY'
        AND public.is_http_url(s.url)
        AND NOT EXISTS(SELECT 1 FROM public.company_domains rejected WHERE rejected.company_id=c.id
          AND rejected.normalized_domain=public.normalize_hostname(s.url) AND rejected.status='rejected')
    ) candidate ORDER BY candidate.priority,candidate.domain LIMIT 1
  ) site ON true
  LEFT JOIN public.company_feed_discovery h ON h.company_id=c.id AND h.domain=coalesce(site.domain,'')
  WHERE (h.next_attempt_at IS NULL OR h.next_attempt_at<=now())
    AND NOT EXISTS (SELECT 1 FROM public.watchlist_items w
      WHERE w.company_id=c.id AND (w.feed_url IS NOT NULL OR w.status<>'active' OR w.blocks_automation OR w.requires_credentials OR w.requires_subscription))
  ORDER BY h.checked_at NULLS FIRST,c.id
  LIMIT least(greatest(p_limit,1), 6)
$$;

CREATE OR REPLACE FUNCTION public.company_feed_record(p_company uuid,p_domain text,p_feed text DEFAULT NULL,p_error text DEFAULT NULL,p_identity text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid; company_name text; host text; source_id uuid;
BEGIN
  SELECT coalesce(c.trade_name,c.legal_name) INTO company_name
  FROM public.companies c WHERE c.id=p_company AND (
    EXISTS(SELECT 1 FROM public.company_domains d WHERE d.company_id=c.id AND d.status='verified' AND d.normalized_domain=p_domain)
    OR EXISTS(SELECT 1 FROM public.company_sources s WHERE s.company_id=c.id AND s.source_role='OFFICIAL_COMPANY' AND public.normalize_hostname(s.url)=p_domain)
    OR (p_domain='' AND p_feed IS NULL));
  IF company_name IS NULL THEN RAISE EXCEPTION 'No official company domain in the catalog'; END IF;
  IF p_feed IS NOT NULL THEN
    IF NOT EXISTS(SELECT 1 FROM public.company_domains d WHERE d.company_id=p_company AND d.status='verified' AND d.normalized_domain=p_domain)
       AND coalesce(length(p_identity),0)<5 THEN RAISE EXCEPTION 'Unverified company domain requires homepage identity evidence'; END IF;
    IF EXISTS(SELECT 1 FROM public.company_domains d WHERE d.company_id=p_company AND d.status='rejected' AND d.normalized_domain=p_domain)
       THEN RAISE EXCEPTION 'Rejected company domain'; END IF;
    host := public.normalize_hostname(p_feed);
    IF p_feed !~ '^https://' OR p_feed ~ '^https://[^/]*[@:]' OR host IS NULL
       OR NOT (host=regexp_replace(p_domain,'^www\.','') OR right(host,length(regexp_replace(p_domain,'^www\.',''))+1)='.'||regexp_replace(p_domain,'^www\.',''))
    THEN RAISE EXCEPTION 'RSS must stay on the verified HTTPS company domain'; END IF;
    SELECT id INTO actor FROM public.profiles WHERE role='admin' AND active ORDER BY created_at,id LIMIT 1;
    IF actor IS NULL THEN RAISE EXCEPTION 'No active administrator for automated source verification'; END IF;
    -- Respect every existing source's pause/access settings, including a manual pause
    -- applied while discovery was fetching. Never resume it by adding a replacement.
    IF NOT EXISTS(SELECT 1 FROM public.watchlist_items w WHERE w.company_id=p_company
       AND (w.feed_url IS NOT NULL OR w.status<>'active' OR w.blocks_automation OR w.requires_credentials OR w.requires_subscription)) THEN
      INSERT INTO public.watchlist_items(source_key,label,kind,source_type_on_conversion,url,normalized_url,normalized_hostname,
        tier,company_id,source_language,cadence,desk,status,verification_status,verified_by,verified_at,feed_url,poll_interval_minutes,notes)
      VALUES('company-rss:'||p_company,company_name||' — Official RSS','company_newsroom','newsroom',p_feed,p_feed,host,
        'tier_b',p_company,'und','daily','global_monitoring','active','verified',actor,now(),p_feed,30,
        'Automatic catalog coverage: verified official domain and fetched RSS/Atom payload; original source attribution required.')
      ON CONFLICT(source_key) DO NOTHING RETURNING id INTO source_id;
    END IF;
  END IF;
  INSERT INTO public.company_feed_discovery(company_id,domain,feed_url,last_error,identity_signal,checked_at,next_attempt_at)
  VALUES(p_company,p_domain,p_feed,left(p_error,300),left(p_identity,300),now(),now()+CASE WHEN p_feed IS NULL THEN interval '7 days' ELSE interval '30 days' END)
  ON CONFLICT(company_id,domain) DO UPDATE SET identity_signal=EXCLUDED.identity_signal,feed_url=EXCLUDED.feed_url,last_error=EXCLUDED.last_error,checked_at=EXCLUDED.checked_at,next_attempt_at=EXCLUDED.next_attempt_at;
  INSERT INTO public.editorial_events(event_type,details) VALUES('COMPANY_FEED_DISCOVERY',jsonb_build_object('company_id',p_company,'domain',p_domain,'feed',p_feed,'source_id',source_id,'error',left(p_error,300)));
  RETURN source_id;
END $$;
REVOKE ALL ON FUNCTION public.company_feed_candidates(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.company_feed_record(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_feed_candidates(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.company_feed_record(uuid,text,text,text,text) TO service_role;
