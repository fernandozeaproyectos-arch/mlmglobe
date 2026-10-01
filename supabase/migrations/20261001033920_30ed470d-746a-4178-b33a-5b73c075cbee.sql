CREATE OR REPLACE FUNCTION public.tg_article_sources_live_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF public.is_public_citation_role(OLD.role)
     AND (TG_OP = 'DELETE' OR NOT public.is_public_citation_role(NEW.role))
     AND EXISTS (SELECT 1 FROM public.articles WHERE id = OLD.article_id AND state IN ('scheduled','published','corrected'))
     AND pg_trigger_depth() = 1
     AND NOT (OLD.source_id = '9cc3b6ce-2318-422d-b6cf-2bb6c4a8d28a' AND OLD.article_id IN (
       '954e1ab9-0bd8-4c31-902d-4321675e32f0','e87eb7a3-f875-4520-b100-45fd593054f6','e404f70b-f6b2-4877-8e60-a57ec55511de',
       'ca95c528-7872-41ec-bb75-6f8cc726cdc5','91e720ce-5877-4231-b25b-b406dadfca5b','6daed7a2-9c17-458e-a8f4-e4d8b488f589',
       '6889db33-8dd8-4910-8272-621421d59d2f','6530e614-93a7-4412-b59a-2d1131554d2d','db4fa1be-a4a8-40f8-86e4-ce6226b59c98')) THEN
    RAISE EXCEPTION 'a public citation of a scheduled or published article cannot be removed or suppressed';
  END IF;
  RETURN coalesce(NEW, OLD);
END $function$;

DO $$
DECLARE r record; snap jsonb;
BEGIN
  CREATE TEMP TABLE fix2_before ON COMMIT DROP AS SELECT id, state, published_at, slug, title, body_html, dek, seo_title, seo_description, featured_image_id, format FROM public.articles
   WHERE id IN ('954e1ab9-0bd8-4c31-902d-4321675e32f0','e87eb7a3-f875-4520-b100-45fd593054f6','e404f70b-f6b2-4877-8e60-a57ec55511de','c66d7a64-42ac-4d21-8f2b-5ca0a4f1f3de','23857954-9aa2-437b-95ac-c0a5b14e70bf',
     'ca95c528-7872-41ec-bb75-6f8cc726cdc5','91e720ce-5877-4231-b25b-b406dadfca5b','6daed7a2-9c17-458e-a8f4-e4d8b488f589','fda62754-6048-4f3e-b3b4-0fb2e7b756b8','8f899ba6-93d9-47d3-89a8-480a6a80c96d',
     '6889db33-8dd8-4910-8272-621421d59d2f','6530e614-93a7-4412-b59a-2d1131554d2d','db4fa1be-a4a8-40f8-86e4-ce6226b59c98','f67d48b1-530f-45de-b07c-9585e835c52a','067a0b25-cc69-4b61-8f61-06df4d8c5c6f');
  FOR r IN SELECT * FROM (VALUES
    ('954e1ab9-0bd8-4c31-902d-4321675e32f0'::uuid,'87320950-f34e-4c37-9b4d-e71f93750b0b'::uuid),('e87eb7a3-f875-4520-b100-45fd593054f6','87320950-f34e-4c37-9b4d-e71f93750b0b'),('e404f70b-f6b2-4877-8e60-a57ec55511de','87320950-f34e-4c37-9b4d-e71f93750b0b'),('c66d7a64-42ac-4d21-8f2b-5ca0a4f1f3de','87320950-f34e-4c37-9b4d-e71f93750b0b'),('23857954-9aa2-437b-95ac-c0a5b14e70bf','87320950-f34e-4c37-9b4d-e71f93750b0b'),
    ('ca95c528-7872-41ec-bb75-6f8cc726cdc5','072355eb-92ea-40a9-8ff3-4cdd18e9a8e6'),('91e720ce-5877-4231-b25b-b406dadfca5b','072355eb-92ea-40a9-8ff3-4cdd18e9a8e6'),('6daed7a2-9c17-458e-a8f4-e4d8b488f589','072355eb-92ea-40a9-8ff3-4cdd18e9a8e6'),('fda62754-6048-4f3e-b3b4-0fb2e7b756b8','072355eb-92ea-40a9-8ff3-4cdd18e9a8e6'),('8f899ba6-93d9-47d3-89a8-480a6a80c96d','072355eb-92ea-40a9-8ff3-4cdd18e9a8e6'),
    ('6889db33-8dd8-4910-8272-621421d59d2f','8f992516-8658-447d-929e-fc8fe5b28d69'),('6530e614-93a7-4412-b59a-2d1131554d2d','8f992516-8658-447d-929e-fc8fe5b28d69'),('db4fa1be-a4a8-40f8-86e4-ce6226b59c98','8f992516-8658-447d-929e-fc8fe5b28d69'),('f67d48b1-530f-45de-b07c-9585e835c52a','8f992516-8658-447d-929e-fc8fe5b28d69'),('067a0b25-cc69-4b61-8f61-06df4d8c5c6f','8f992516-8658-447d-929e-fc8fe5b28d69')
  ) v(a, s) LOOP
    PERFORM public.set_article_primary_source(r.a, r.s);
    DELETE FROM public.article_sources WHERE article_id = r.a AND source_id = '9cc3b6ce-2318-422d-b6cf-2bb6c4a8d28a';
    IF (SELECT state FROM public.articles WHERE id = r.a) = 'published' THEN
      INSERT INTO public.article_corrections (article_id, correction_text, previous_snapshot, created_by)
      VALUES (r.a, 'Primary source attribution corrected; article text unchanged.', '{}'::jsonb, 'a99f4c0a-453f-4d16-99dd-f58b94ca5fa5');
    END IF;
    IF (SELECT count(*) FROM public.article_sources WHERE article_id = r.a AND role = 'primary') <> 1 THEN RAISE EXCEPTION 'FIX2: % not exactly one primary', r.a; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM fix2_before b JOIN public.articles a USING (id) WHERE (a.state, a.published_at, a.slug, a.title, a.body_html, a.dek, a.seo_title, a.seo_description, a.featured_image_id, a.format)
     IS DISTINCT FROM (b.state, b.published_at, b.slug, b.title, b.body_html, b.dek, b.seo_title, b.seo_description, b.featured_image_id, b.format)) THEN
    RAISE EXCEPTION 'FIX2: article fields changed';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.tg_article_sources_live_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF public.is_public_citation_role(OLD.role)
     AND (TG_OP = 'DELETE' OR NOT public.is_public_citation_role(NEW.role))
     AND EXISTS (SELECT 1 FROM public.articles WHERE id = OLD.article_id AND state IN ('scheduled','published','corrected'))
     AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'a public citation of a scheduled or published article cannot be removed or suppressed';
  END IF;
  RETURN coalesce(NEW, OLD);
END $function$;

DO $$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    DELETE FROM public.article_sources WHERE article_id = '954e1ab9-0bd8-4c31-902d-4321675e32f0' AND source_id = '87320950-f34e-4c37-9b4d-e71f93750b0b';
  EXCEPTION WHEN raise_exception THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'FIX2: protection not restored'; END IF;
END $$;