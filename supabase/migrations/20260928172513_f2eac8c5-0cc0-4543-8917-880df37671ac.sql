CREATE OR REPLACE FUNCTION private.engine_auto_create_draft(p_signal uuid, p_author uuid, p_title text, p_dek text, p_body text, p_slug text, p_seo_title text, p_seo_description text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a uuid; sig public.watch_signals;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = p_author AND active) THEN
    RAISE EXCEPTION 'author not found or inactive' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO sig FROM public.watch_signals WHERE id = p_signal FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'signal not found'; END IF;
  IF sig.status <> 'new' OR sig.article_id IS NOT NULL OR sig.draft_generated_at IS NOT NULL THEN
    RAISE EXCEPTION 'signal already drafted or handled';
  END IF;
  INSERT INTO public.articles(article_language, title, dek, body_html, slug, format, nature, state, author_id, seo_title, seo_description)
  VALUES ('en', p_title, p_dek, p_body, p_slug, 'news', 'editorial', 'draft', p_author,
          nullif(left(p_seo_title,70),''), nullif(left(p_seo_description,170),''))
  RETURNING id INTO a;
  -- Link only. Source attachment/verification and triage stay with a human editor (convert_signal_to_article).
  UPDATE public.watch_signals SET article_id = a, draft_generated_at = now() WHERE id = p_signal;
  IF sig.company_id IS NOT NULL THEN
    INSERT INTO public.article_companies(article_id, company_id, response_required)
    SELECT a, sig.company_id, (ar.editorial_risk = 'enhanced') FROM public.articles ar WHERE ar.id = a
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN a;
END $$;
REVOKE ALL ON FUNCTION private.engine_auto_create_draft(uuid,uuid,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.engine_auto_create_draft(uuid,uuid,text,text,text,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.engine_auto_create_draft(p_signal uuid, p_author uuid, p_title text, p_dek text, p_body text, p_slug text, p_seo_title text, p_seo_description text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.engine_auto_create_draft(p_signal, p_author, p_title, p_dek, p_body, p_slug, p_seo_title, p_seo_description) $$;
REVOKE ALL ON FUNCTION public.engine_auto_create_draft(uuid,uuid,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_auto_create_draft(uuid,uuid,text,text,text,text,text,text) TO service_role;