-- 0017: atomic workflow RPCs (SECURITY INVOKER, RLS applies) and internal notes columns.
CREATE OR REPLACE FUNCTION public.record_watch_check(p_item_id uuid, p_result public.watch_check_result, p_notes text, p_error_message text, p_signals jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_check uuid; s jsonb;
BEGIN
  INSERT INTO public.watch_checks (watchlist_item_id, result, notes, error_message)
  VALUES (p_item_id, p_result, p_notes, p_error_message) RETURNING id INTO v_check;
  IF p_result = 'findings' THEN
    FOR s IN SELECT * FROM jsonb_array_elements(coalesce(p_signals, '[]'::jsonb)) LOOP
      INSERT INTO public.watch_signals (watch_check_id, watchlist_item_id, headline, url, summary, priority, requires_legal_review)
      VALUES (v_check, p_item_id, s->>'headline', nullif(s->>'url',''), nullif(s->>'summary',''),
              coalesce(nullif(s->>'priority',''),'routine')::public.signal_priority,
              coalesce((s->>'requires_legal_review')::boolean, false));
    END LOOP;
  END IF;
  RETURN v_check;
END $$;

CREATE OR REPLACE FUNCTION public.set_article_primary_source(p_article_id uuid, p_source_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.article_sources SET role = 'supporting'
   WHERE article_id = p_article_id AND role = 'primary' AND source_id <> p_source_id;
  IF EXISTS (SELECT 1 FROM public.article_sources WHERE article_id = p_article_id AND source_id = p_source_id) THEN
    UPDATE public.article_sources SET role = 'primary' WHERE article_id = p_article_id AND source_id = p_source_id;
  ELSE
    INSERT INTO public.article_sources (article_id, source_id, role) VALUES (p_article_id, p_source_id, 'primary');
  END IF;
  UPDATE public.articles SET primary_source_id = p_source_id WHERE id = p_article_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'article not found or not editable'; END IF;
  RETURN p_source_id;
END $$;

REVOKE ALL ON FUNCTION public.record_watch_check(uuid, public.watch_check_result, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_article_primary_source(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_watch_check(uuid, public.watch_check_result, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_article_primary_source(uuid, uuid) TO authenticated;

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS internal_notes text;
ALTER TABLE public.company_domains ADD COLUMN IF NOT EXISTS internal_notes text;