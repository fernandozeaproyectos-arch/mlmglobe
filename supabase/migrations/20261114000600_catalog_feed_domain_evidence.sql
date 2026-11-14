-- Store the already-observed deterministic official-site identity evidence as a
-- company domain record, so the existing newsroom/domain guard can validate it.
-- This never changes company visibility or verification-attempt history.
CREATE OR REPLACE FUNCTION private.confirm_catalog_feed_domain(p_company uuid,p_domain text,p_identity text,p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE official text;
BEGIN
  IF EXISTS(SELECT 1 FROM public.company_domains WHERE company_id=p_company AND normalized_domain=p_domain AND status='verified') THEN RETURN; END IF;
  IF coalesce(length(p_identity),0)<5 THEN RAISE EXCEPTION 'Official homepage identity evidence is required'; END IF;
  SELECT url INTO official FROM public.company_sources WHERE company_id=p_company AND source_role='OFFICIAL_COMPANY' AND public.normalize_hostname(url)=p_domain ORDER BY position,id LIMIT 1;
  IF official IS NULL THEN RAISE EXCEPTION 'Domain is not an official company catalog source'; END IF;
  IF EXISTS(SELECT 1 FROM public.company_domains WHERE normalized_domain=p_domain AND (company_id<>p_company OR status='rejected')) THEN RAISE EXCEPTION 'Conflicting or rejected domain remains excluded'; END IF;
  INSERT INTO public.company_domains(company_id,normalized_domain,domain_type,status,evidence_url,verified_at,verified_by,internal_notes)
  VALUES(p_company,p_domain,'corporate','verified',official,now(),p_actor,'Automatic RSS discovery; exact official homepage identity: '||left(p_identity,300))
  ON CONFLICT(normalized_domain) DO UPDATE SET status='verified',evidence_url=EXCLUDED.evidence_url,verified_at=EXCLUDED.verified_at,verified_by=EXCLUDED.verified_by,internal_notes=EXCLUDED.internal_notes
  WHERE public.company_domains.company_id=p_company AND public.company_domains.status='unverified';
  INSERT INTO public.editorial_events(event_type,details) VALUES('COMPANY_FEED_DOMAIN_VERIFIED',jsonb_build_object('company_id',p_company,'domain',p_domain,'identity',left(p_identity,300),'actor',p_actor));
END $$;
REVOKE ALL ON FUNCTION private.confirm_catalog_feed_domain(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
DO $$
DECLARE definition text; marker text;
BEGIN
  definition:=pg_get_functiondef('public.company_feed_record(uuid,text,text,text,text)'::regprocedure);
  marker:=$marker$IF actor IS NULL THEN RAISE EXCEPTION 'No active administrator for automated source verification'; END IF;$marker$;
  IF position('PERFORM private.confirm_catalog_feed_domain' IN definition)=0 THEN
    IF position(marker IN definition)=0 THEN RAISE EXCEPTION 'Unexpected company feed registration implementation'; END IF;
    EXECUTE replace(definition,marker,marker||chr(10)||'    PERFORM private.confirm_catalog_feed_domain(p_company,p_domain,p_identity,actor);');
  END IF;
END $$;
-- Finish registration for feeds whose source identity was verified before this
-- compatibility repair. Only persisted successful identity evidence is eligible.
DO $$ DECLARE candidate record; actor uuid;
BEGIN
  SELECT id INTO actor FROM public.profiles WHERE role='admin' AND active ORDER BY created_at,id LIMIT 1;
  IF actor IS NULL THEN RAISE EXCEPTION 'No active administrator for catalog domain evidence'; END IF;
  FOR candidate IN SELECT * FROM public.company_feed_discovery WHERE feed_url IS NOT NULL AND length(identity_signal)>=5 LOOP
    PERFORM private.confirm_catalog_feed_domain(candidate.company_id,candidate.domain,candidate.identity_signal,actor);
  END LOOP;
END $$;
