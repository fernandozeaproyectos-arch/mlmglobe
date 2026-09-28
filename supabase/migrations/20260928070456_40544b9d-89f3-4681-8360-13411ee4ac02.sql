ALTER TYPE public.article_language ADD VALUE IF NOT EXISTS 'pt';
ALTER TABLE public.media_assets ADD COLUMN IF NOT EXISTS alt_pt text, ADD COLUMN IF NOT EXISTS caption_pt text;
ALTER TABLE public.editorial_settings ADD COLUMN IF NOT EXISTS fallback_alt_pt text;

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
  RETURN b;
END $function$;

CREATE OR REPLACE FUNCTION public.article_fallback_image_resolves(p_article_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH a AS (SELECT article_language l FROM public.articles WHERE id = p_article_id)
  SELECT EXISTS (SELECT 1 FROM a, public.article_topics at JOIN public.topics t ON t.id = at.topic_id
                 WHERE at.article_id = p_article_id AND t.active AND t.is_public AND t.fallback_image_id IS NOT NULL
                   AND cardinality(public.media_publication_problems(t.fallback_image_id, a.l, NULL)) = 0)
      OR EXISTS (SELECT 1 FROM a, public.editorial_settings s
                 WHERE cardinality(public.media_publication_problems(s.default_article_image_id, a.l,
                         CASE a.l::text WHEN 'en' THEN s.fallback_alt_en WHEN 'pt' THEN s.fallback_alt_pt ELSE s.fallback_alt_es END)) = 0)
$function$;

CREATE OR REPLACE VIEW public.public_editorial_articles AS
 SELECT a.article_language, a.slug, a.title, a.dek, a.body_html, a.format,
    au.display_name AS author_name, au.slug AS author_slug, a.published_at,
    COALESCE((SELECT max(c.corrected_at) FROM article_corrections c WHERE c.article_id = a.id), a.published_at) AS updated_at,
    (a.state = 'corrected'::article_state) AS has_corrections,
    m.storage_path AS image_path, m.width AS image_width, m.height AS image_height, m.credit AS image_credit,
    CASE a.article_language::text WHEN 'en' THEN m.alt_en WHEN 'pt' THEN m.alt_pt ELSE m.alt_es END AS image_alt,
    CASE a.article_language::text WHEN 'en' THEN m.caption_en WHEN 'pt' THEN m.caption_pt ELSE m.caption_es END AS image_caption,
    ps.publication_name AS primary_source_publication, ps.source_title AS primary_source_title,
    ps.url AS primary_source_url, ps.published_date AS primary_source_date
   FROM articles a
     JOIN authors au ON au.id = a.author_id AND au.active AND au.is_public
     LEFT JOIN media_assets m ON m.id = a.featured_image_id
     LEFT JOIN sources ps ON ps.id = a.primary_source_id
  WHERE a.nature = 'editorial'::article_nature AND a.state = ANY (ARRAY['published'::article_state, 'corrected'::article_state]);

CREATE OR REPLACE VIEW public.public_partner_articles AS
 SELECT a.article_language, a.slug, a.title, a.dek, a.body_html, a.format, a.partner_type,
    true AS is_partner_content,
    CASE a.article_language::text WHEN 'en' THEN 'Partner content'::text WHEN 'pt' THEN 'Conteúdo de parceiro'::text ELSE 'Contenido de socio'::text END AS partner_disclosure,
    au.display_name AS author_name, au.slug AS author_slug, a.published_at,
    COALESCE((SELECT max(c.corrected_at) FROM article_corrections c WHERE c.article_id = a.id), a.published_at) AS updated_at,
    (a.state = 'corrected'::article_state) AS has_corrections,
    m.storage_path AS image_path, m.width AS image_width, m.height AS image_height, m.credit AS image_credit,
    CASE a.article_language::text WHEN 'en' THEN m.alt_en WHEN 'pt' THEN m.alt_pt ELSE m.alt_es END AS image_alt,
    ps.publication_name AS primary_source_publication, ps.source_title AS primary_source_title,
    ps.url AS primary_source_url, ps.published_date AS primary_source_date
   FROM articles a
     JOIN authors au ON au.id = a.author_id AND au.active AND au.is_public
     LEFT JOIN media_assets m ON m.id = a.featured_image_id
     LEFT JOIN sources ps ON ps.id = a.primary_source_id
  WHERE a.nature = 'partner'::article_nature AND a.state = ANY (ARRAY['published'::article_state, 'corrected'::article_state]);