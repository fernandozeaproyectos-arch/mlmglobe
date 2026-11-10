-- Owner instruction: use the original article cover with attribution, never an invented category graphic.
-- Editorial source use is explicit and distinct from ownership, a CC license, or press-license confirmation.
ALTER TYPE public.image_rights_status ADD VALUE IF NOT EXISTS 'editorial_source';

CREATE OR REPLACE FUNCTION private.media_publication_problems(p_media uuid, p_lang public.article_language, p_alt_override text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets; b text[] := '{}'; provenance jsonb;
BEGIN
  SELECT * INTO m FROM public.media_assets WHERE id = p_media;
  IF NOT FOUND THEN RETURN ARRAY['image_missing']; END IF;
  IF m.rights_status::text NOT IN ('owned','licensed','official_press_confirmed','editorial_source') THEN b := b || 'image_rights_not_confirmed'::text; END IF;
  IF btrim(coalesce(m.image_source,'')) = '' THEN b := b || 'image_source_missing'::text; END IF;
  IF m.rights_status::text IN ('licensed','official_press_confirmed','editorial_source') AND btrim(coalesce(m.credit,'')) = '' THEN b := b || 'image_credit_missing'::text; END IF;
  IF m.rights_status::text = 'editorial_source' THEN
    BEGIN provenance := m.rights_internal_notes::jsonb; EXCEPTION WHEN others THEN provenance := '{}'::jsonb; END;
    IF provenance->>'provider' IS DISTINCT FROM 'article_source'
      OR coalesce(provenance->>'signal_id','') = ''
      OR coalesce(provenance->>'original_url','') !~ '^https://'
      OR coalesce(provenance->>'source_page','') !~ '^https://'
      OR coalesce(provenance->>'sha256','') !~ '^[0-9a-f]{64}$' THEN
      b := b || 'image_source_provenance_missing'::text;
    END IF;
  END IF;
  IF btrim(coalesce(p_alt_override, CASE p_lang::text WHEN 'en' THEN m.alt_en WHEN 'pt' THEN m.alt_pt ELSE m.alt_es END,'')) = '' THEN b := b || 'image_alt_missing'::text; END IF;
  IF m.processing_status <> 'ready' THEN b := b || 'image_processing_pending'::text; END IF;
  IF NOT (coalesce(m.variants,'{}'::jsonb) ? 'article' AND m.variants ? 'card' AND m.variants ? 'social') THEN b := b || 'image_variants_missing'::text; END IF;
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION private.guard_real_news_cover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets;
BEGIN
  IF NEW.nature::text <> 'editorial' OR NEW.format::text <> 'news' OR NEW.state::text NOT IN ('published','corrected') THEN RETURN NEW; END IF;
  -- Do not interrupt existing stories while they are repaired; enforce every new publication or changed cover.
  IF TG_OP = 'UPDATE' AND OLD.state::text IN ('published','corrected') AND NEW.featured_image_id IS NOT DISTINCT FROM OLD.featured_image_id THEN RETURN NEW; END IF;
  SELECT * INTO m FROM public.media_assets WHERE id = NEW.featured_image_id;
  IF NOT FOUND OR m.id::text ~ '^a1b2c3d4-0000-4000-8000-000000000(001|002|2[0-9][0-9])$'
    OR coalesce(m.rights_internal_notes,'') ~ '"provider"[[:space:]]*:[[:space:]]*"(wikimedia_commons|openverse)"'
    OR m.mime_type NOT IN ('image/jpeg','image/png','image/webp')
    OR coalesce(m.width,0) < 400 OR coalesce(m.height,0) < 240 THEN
    RAISE EXCEPTION 'News requires its real article photograph; generic and illustrative covers are not allowed';
  END IF;
  IF cardinality(private.media_publication_problems(m.id,NEW.article_language,NULL)) > 0 THEN
    RAISE EXCEPTION 'News cover is not ready or lacks required provenance';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_real_news_cover() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS articles_real_news_cover ON public.articles;
CREATE TRIGGER articles_real_news_cover BEFORE INSERT OR UPDATE OF state, featured_image_id ON public.articles
FOR EACH ROW EXECUTE FUNCTION private.guard_real_news_cover();
