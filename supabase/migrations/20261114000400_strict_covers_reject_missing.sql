-- Owner instruction: never publish without a real cover, reject failed cover lookups.
CREATE OR REPLACE FUNCTION private.guard_real_news_cover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets;
BEGIN
  IF NEW.nature::text <> 'editorial' OR NEW.format::text <> 'news' OR NEW.state::text NOT IN ('published','corrected') THEN RETURN NEW; END IF;
  -- Do not interrupt existing stories while they are repaired; enforce every new publication or changed cover.
  IF TG_OP = 'UPDATE' AND OLD.state::text IN ('published','corrected') AND NEW.state IS NOT DISTINCT FROM OLD.state AND NEW.featured_image_id IS NOT DISTINCT FROM OLD.featured_image_id THEN RETURN NEW; END IF;
  SELECT * INTO m FROM public.media_assets WHERE id = NEW.featured_image_id;
  IF NOT FOUND OR m.id::text ~ '^a1b2c3d4-0000-4000-8000-000000000(001|002|2[0-9][0-9])$'
    OR coalesce(m.rights_internal_notes,'') ~ '"provider"[[:space:]]*:[[:space:]]*"(wikimedia_commons|openverse|generated|category_cover|ai_generated|openai|dall-e|brand_cover)"'
    OR m.mime_type NOT IN ('image/jpeg','image/png','image/webp')
    OR coalesce(m.width,0) < 400 OR coalesce(m.height,0) < 240 THEN
    RAISE EXCEPTION 'News requires its real article photograph; generic and illustrative covers are not allowed';
  END IF;
  IF cardinality(private.media_publication_problems(m.id,NEW.article_language,NULL)) > 0 THEN
    RAISE EXCEPTION 'News cover is not ready or lacks required provenance';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='media-variants' AND o.name=m.variants->'article'->>'path') THEN
    RAISE EXCEPTION 'News cover file is missing from storage';
  END IF;
  IF public.is_portal_rss_article(NEW.id) AND coalesce(m.rights_internal_notes,'') !~ '"provider"[[:space:]]*:[[:space:]]*"article_source"' THEN
    RAISE EXCEPTION 'RSS news requires the original article source photograph';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_real_news_cover() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS articles_real_news_cover ON public.articles;
CREATE TRIGGER articles_real_news_cover BEFORE INSERT OR UPDATE OF state, featured_image_id ON public.articles
FOR EACH ROW EXECUTE FUNCTION private.guard_real_news_cover();

CREATE OR REPLACE FUNCTION public.portal_rss_reject_no_cover(p_signal uuid,p_reason text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE signal public.watch_signals; article public.articles; actor uuid;
BEGIN
  SELECT * INTO signal FROM public.watch_signals WHERE id=p_signal FOR UPDATE;
  IF NOT FOUND OR signal.status::text<>'new' THEN RETURN false; END IF;
  IF signal.article_id IS NOT NULL THEN
    SELECT * INTO article FROM public.articles WHERE id=signal.article_id FOR UPDATE;
    IF article.state::text IN ('published','corrected','retired') THEN RETURN false; END IF;
    IF NOT public.is_portal_rss_article(article.id) THEN RAISE EXCEPTION 'Not a portal RSS draft'; END IF;
    UPDATE public.articles SET state='retired' WHERE id=article.id;
  END IF;
  SELECT id INTO actor FROM public.profiles WHERE role='admin' AND active ORDER BY created_at,id LIMIT 1;
  IF actor IS NULL THEN RAISE EXCEPTION 'No active administrator for automated rejection'; END IF;
  UPDATE public.watch_signals SET triaged_by=actor,triaged_at=now(),status='discarded',discard_reason='Rejected automatically: no usable real original-source cover photograph' WHERE id=p_signal;
  INSERT INTO public.editorial_events(event_type,signal_id,article_id,details)
  VALUES('PORTAL_RSS_REJECTED',p_signal,signal.article_id,jsonb_build_object('policy','rss-portal-v1','reason','missing_real_cover','photo_error',left(p_reason,300),'automatic',true));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.portal_rss_reject_no_cover(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_rss_reject_no_cover(uuid,text) TO service_role;

-- Resolve only existing missing-cover-only RSS holds on unpublished drafts.
-- Preserve every published/corrected/retired article and substantive editorial hold.
DO $$ DECLARE pending record;
BEGIN
  FOR pending IN
    SELECT DISTINCT ON(s.id) s.id,latest.details
    FROM public.watch_signals s JOIN public.articles a ON a.id=s.article_id
    JOIN LATERAL(SELECT e.event_type,e.details FROM public.editorial_events e
      WHERE e.signal_id=s.id AND e.event_type IN ('PORTAL_RSS_HOLD','PORTAL_RSS_FAILED','PORTAL_RSS_PUBLISHED','PORTAL_RSS_REJECTED')
      ORDER BY e.occurred_at DESC LIMIT 1) latest ON true
    WHERE s.status='new' AND a.rss_policy='rss-portal-v1' AND a.state IN ('draft','in_review')
      AND a.featured_image_id IS NULL AND latest.event_type='PORTAL_RSS_HOLD'
      AND latest.details->'reasons'='["missing_cover"]'::jsonb
  LOOP
    PERFORM public.portal_rss_reject_no_cover(pending.id,pending.details->>'photo_error');
  END LOOP;
END $$;
