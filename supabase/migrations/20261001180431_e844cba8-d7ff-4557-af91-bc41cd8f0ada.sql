ALTER TABLE public.media_assets ADD COLUMN processing_status text NOT NULL DEFAULT 'ready'
  CHECK (processing_status IN ('ready','image_processing_pending'));

CREATE OR REPLACE FUNCTION private.media_publication_problems(p_media uuid, p_lang article_language, p_alt_override text DEFAULT NULL::text)
 RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE m public.media_assets; b text[] := '{}';
BEGIN
  SELECT * INTO m FROM public.media_assets WHERE id = p_media;
  IF NOT FOUND THEN RETURN ARRAY['image_missing']; END IF;
  IF m.rights_status NOT IN ('owned','licensed','official_press_confirmed') THEN b := b || 'image_rights_not_confirmed'::text; END IF;
  IF btrim(coalesce(m.image_source, '')) = '' THEN b := b || 'image_source_missing'::text; END IF;
  IF m.rights_status IN ('licensed','official_press_confirmed') AND btrim(coalesce(m.credit, '')) = '' THEN b := b || 'image_credit_missing'::text; END IF;
  IF btrim(coalesce(p_alt_override, CASE p_lang::text WHEN 'en' THEN m.alt_en WHEN 'pt' THEN m.alt_pt ELSE m.alt_es END, '')) = '' THEN b := b || 'image_alt_missing'::text; END IF;
  IF m.processing_status <> 'ready' THEN b := b || 'image_processing_pending'::text; END IF;
  IF NOT (coalesce(m.variants,'{}'::jsonb) ? 'article' AND m.variants ? 'card' AND m.variants ? 'social') THEN b := b || 'image_variants_missing'::text; END IF;
  RETURN b;
END $function$;