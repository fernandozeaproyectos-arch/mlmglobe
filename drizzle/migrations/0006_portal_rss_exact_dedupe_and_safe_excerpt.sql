DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.engine_record_run(uuid,uuid,jsonb,text)'::regprocedure) INTO definition;
 definition:=replace(definition, 'WHERE s.observed_at > now() - interval ''14 days''', 'WHERE (s.url = it->>''url'' OR public.normalize_headline(s.headline) = public.normalize_headline(it->>''title''))');
 definition:=replace(definition, 'AND public.normalize_headline(regexp_replace(s.headline, ''[-–—/_]+'', '' '', ''g'')) = public.normalize_headline(regexp_replace(it->>''title'', ''[-–—/_]+'', '' '', ''g''))', '');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.portal_rss_create_draft(uuid,text,text,text,text,timestamptz)'::regprocedure) INTO definition;
 definition:=replace(definition, 'left(p_source_body,380)', 'public.html_escape(left(p_source_body,320))');
 definition:=replace(definition, 'public.html_escape(left(p_source_body,320))', 'replace(replace(replace(left(p_source_body,320), ''&'', ''&amp;''), ''<'', ''&lt;''), ''>'', ''&gt;'')');
 EXECUTE definition;
END $$;