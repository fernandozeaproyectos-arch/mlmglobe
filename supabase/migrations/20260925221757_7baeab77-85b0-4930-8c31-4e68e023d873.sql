-- 0022: AI/converted drafts inherit a single high-confidence company match from their signal.
-- A signal carries company_id only when exactly one tracked company matched (see src/lib/engine/pipeline.ts);
-- ambiguous or absent matches stay NULL and are left for manual editorial selection.
CREATE OR REPLACE FUNCTION public.engine_create_draft(p_signal uuid, p_author uuid, p_language public.article_language, p_title text, p_dek text, p_body text, p_slug text, p_seo_title text, p_seo_description text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE a uuid; c uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = p_author AND active) THEN
    RAISE EXCEPTION 'author not found or inactive' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.articles(article_language, title, dek, body_html, slug, format, nature, state, author_id, seo_title, seo_description)
  VALUES (p_language, p_title, p_dek, p_body, p_slug, 'news', 'editorial', 'draft', p_author,
          nullif(left(p_seo_title,70),''), nullif(left(p_seo_description,170),''))
  RETURNING id INTO a;
  PERFORM public.convert_signal_to_article(p_signal, a, NULL);
  UPDATE public.watch_signals SET draft_generated_at = now() WHERE id = p_signal;
  SELECT s.company_id INTO c FROM public.watch_signals s JOIN public.companies co ON co.id = s.company_id WHERE s.id = p_signal;
  IF c IS NOT NULL THEN
    INSERT INTO public.article_companies(article_id, company_id, response_required)
    SELECT a, c, (ar.editorial_risk = 'enhanced') FROM public.articles ar WHERE ar.id = a
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN a;
END $function$;