-- Attribute official RSS citations to the verified feed owner. The detected
-- company stays attached to the article as its subject.
DO $$
DECLARE
  definition text;
  previous text := 'VALUES(sig.company_id,sig.url,public.normalize_hostname(sig.url)';
  corrected text := $args$VALUES(CASE WHEN coalesce(w.source_type_on_conversion, CASE WHEN w.kind='company_newsroom' THEN 'newsroom'::public.source_type ELSE 'media'::public.source_type END) IN ('official_site','newsroom') THEN w.company_id ELSE sig.company_id END,sig.url,public.normalize_hostname(sig.url)$args$;
BEGIN
  SELECT pg_get_functiondef('public.portal_rss_create_draft(uuid,text,text,text,text,timestamptz)'::regprocedure) INTO definition;
  IF position(corrected IN definition)>0 THEN RETURN; END IF;
  IF position(previous IN definition)=0 THEN
    RAISE EXCEPTION 'Unexpected portal RSS citation implementation';
  END IF;
  EXECUTE replace(definition,previous,corrected);
END $$;
