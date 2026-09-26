-- Prompt 5.2 evidence-package safeguards (10 checks). Runs inside one DO block that always raises at the end,
-- so every change is undone. Expect: "RESULT 10 / 10 passed; failures:" (empty).
-- Requires the FTC–Amway detection's retrieved evidence (signal ccc6c741-fa4a-45f6-b5a8-de0ccd2d012d).
-- Checks: duplicate kind+URL, duplicate content hash, no text on failed extraction, excerpt never primary,
-- related-document traceability, no visitor grant, no browser writes, visitor read denied, draft unchanged, no public view.
DO $$
DECLARE pass int := 0; fail text := ''; sig uuid := 'ccc6c741-fa4a-45f6-b5a8-de0ccd2d012d'; n int; h text;
BEGIN
  BEGIN INSERT INTO public.source_evidence(signal_id,evidence_kind,authority,url,canonical_url,extraction_status) SELECT signal_id,evidence_kind,authority,url,canonical_url,'network_error' FROM public.source_evidence WHERE signal_id=sig AND evidence_kind='full_source'; fail:=fail||' dupurl'; EXCEPTION WHEN unique_violation THEN pass:=pass+1; END;
  SELECT content_hash INTO h FROM public.source_evidence WHERE signal_id=sig AND evidence_kind='full_source';
  BEGIN INSERT INTO public.source_evidence(signal_id,evidence_kind,authority,url,canonical_url,body_text,content_hash,extraction_status) VALUES (sig,'full_source','primary','https://ftc.gov/x','https://ftc.gov/x','t',h,'ok'); fail:=fail||' duphash'; EXCEPTION WHEN unique_violation THEN pass:=pass+1; END;
  BEGIN INSERT INTO public.source_evidence(signal_id,evidence_kind,authority,url,canonical_url,body_text,content_hash,extraction_status) VALUES (sig,'full_source','primary','https://ftc.gov/y','https://ftc.gov/y','fake','zz','anti_bot'); fail:=fail||' fabricate'; EXCEPTION WHEN check_violation THEN pass:=pass+1; END;
  BEGIN INSERT INTO public.source_evidence(signal_id,evidence_kind,authority,url,canonical_url,extraction_status) VALUES (sig,'discovery_excerpt','primary','https://ftc.gov/z','https://ftc.gov/z','not_attempted'); fail:=fail||' excerpt_primary'; EXCEPTION WHEN check_violation THEN pass:=pass+1; END;
  SELECT count(*) INTO n FROM public.source_evidence d JOIN public.source_evidence p ON p.id=d.parent_evidence_id WHERE d.evidence_kind='related_document' AND p.evidence_kind='full_source' AND p.signal_id=d.signal_id AND d.signal_id=sig;
  IF n=2 THEN pass:=pass+1; ELSE fail:=fail||' trace'; END IF;
  IF NOT has_table_privilege('anon','public.source_evidence','SELECT') THEN pass:=pass+1; ELSE fail:=fail||' anon'; END IF;
  IF NOT has_table_privilege('authenticated','public.source_evidence','INSERT') AND NOT has_table_privilege('authenticated','public.source_evidence','UPDATE') AND NOT has_table_privilege('authenticated','public.source_evidence','DELETE') THEN pass:=pass+1; ELSE fail:=fail||' write'; END IF;
  SET LOCAL ROLE anon;
  BEGIN PERFORM 1 FROM public.source_evidence; fail:=fail||' anonread'; EXCEPTION WHEN insufficient_privilege THEN pass:=pass+1; END;
  RESET ROLE;
  SELECT count(*) INTO n FROM public.articles WHERE md5(body_html)='7af7c881b8fba60e494d763932bde342' AND updated_at='2026-09-25 22:05:35.55338+00' AND state='draft';
  IF n=1 THEN pass:=pass+1; ELSE fail:=fail||' draft'; END IF;
  SELECT count(*) INTO n FROM information_schema.view_table_usage WHERE table_name='source_evidence';
  IF n=0 THEN pass:=pass+1; ELSE fail:=fail||' view'; END IF;
  RAISE EXCEPTION 'RESULT % / 10 passed; failures:%', pass, fail;
END $$;
