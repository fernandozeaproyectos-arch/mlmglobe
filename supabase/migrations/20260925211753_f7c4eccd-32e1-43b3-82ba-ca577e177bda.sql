CREATE OR REPLACE FUNCTION public.article_publication_blockers(p_article_id uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE a public.articles; p public.sources; b text[] := '{}'; n int;
BEGIN
  SELECT * INTO a FROM public.articles WHERE id = p_article_id;
  IF NOT FOUND THEN RETURN ARRAY['article_not_found']; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = a.author_id AND active) THEN b := array_append(b, 'author_inactive'::text); END IF;
  IF btrim(coalesce(a.body_html, '')) = '' THEN b := array_append(b, 'empty_body'::text); END IF;
  -- AI draft verification notes must be resolved and removed before publication
  IF a.body_html ILIKE '%To verify before publication%' OR a.body_html ILIKE '%Pendiente de verificar%' THEN b := array_append(b, 'unresolved_verification_notes'::text); END IF;

  SELECT count(*) INTO n FROM public.article_sources WHERE article_id = p_article_id AND role = 'primary';
  IF n <> 1 THEN b := array_append(b, 'exactly_one_primary_source'::text); END IF;
  SELECT s.* INTO p FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
   WHERE x.article_id = p_article_id AND x.role = 'primary' LIMIT 1;
  IF a.primary_source_id IS DISTINCT FROM p.id THEN b := array_append(b, 'primary_source_mismatch'::text); END IF;
  IF p.id IS NOT NULL THEN
    IF p.verification_status <> 'verified' THEN b := array_append(b, 'primary_source_unverified'::text); END IF;
    IF p.tier NOT IN ('tier_a','tier_b','tier_c','tier_d') THEN b := array_append(b, 'primary_source_tier'::text); END IF;
  END IF;

  IF NOT (EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id)
       OR EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id)
       OR EXISTS (SELECT 1 FROM public.article_countries WHERE article_id = p_article_id)
       OR EXISTS (SELECT 1 FROM public.article_topics at JOIN public.topics t ON t.id = at.topic_id
                  WHERE at.article_id = p_article_id AND t.active AND t.is_public)) THEN
    b := array_append(b, 'no_subject'::text);
  END IF;

  IF a.featured_image_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.media_assets m WHERE m.id = a.featured_image_id
               AND btrim(coalesce(CASE a.article_language WHEN 'en' THEN m.alt_en ELSE m.alt_es END, '')) = '') THEN
      b := array_append(b, 'featured_image_alt_missing'::text);
    END IF;
  ELSIF a.format = 'analysis' THEN
    b := array_append(b, 'analysis_requires_custom_image'::text);
  ELSIF NOT public.article_fallback_image_resolves(p_article_id) THEN
    b := array_append(b, 'no_fallback_image'::text);
  END IF;

  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND s.tier = 'tier_e') THEN b := array_append(b, 'tier_e_attached'::text); END IF;
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND public.is_public_citation_role(x.role) AND s.verification_status = 'rejected') THEN
    b := array_append(b, 'rejected_public_citation'::text); END IF;
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND s.tier = 'tier_d'
               AND (s.source_title IS NULL OR btrim(s.source_title) = '' OR btrim(s.publication_name) = '')) THEN
    b := array_append(b, 'tier_d_citation_incomplete'::text); END IF;
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND s.tier = 'tier_d'
               AND public.normalize_headline(s.source_title) = public.normalize_headline(a.title)) THEN
    b := array_append(b, 'headline_not_original'::text); END IF;

  IF a.editorial_risk = 'routine' THEN
    IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
               WHERE x.article_id = p_article_id AND s.tier = 'tier_d' AND x.role NOT IN ('primary','attribution')) THEN
      b := array_append(b, 'tier_d_requires_public_citation_role'::text); END IF;
    IF cardinality(public.article_forcing_conditions(p_article_id)) > 0 THEN
      b := array_append(b, 'enhanced_risk_required'::text); END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
               WHERE x.article_id = p_article_id AND s.tier = 'tier_d' AND x.role NOT IN ('attribution','supporting')) THEN
      b := array_append(b, 'enhanced_tier_d_only_attribution_or_supporting'::text); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.article_state_history h
                   WHERE h.article_id = p_article_id AND h.to_state = 'pending_verification') THEN
      b := array_append(b, 'enhanced_requires_pending_verification'::text); END IF;
    IF p.id IS NULL OR p.tier NOT IN ('tier_a','tier_b') THEN
      b := array_append(b, 'enhanced_primary_must_be_tier_a_or_b'::text); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id AND response_required)
       AND NOT EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id AND response_required) THEN
      b := array_append(b, 'enhanced_requires_response_subject'::text); END IF;
    IF EXISTS (SELECT 1 FROM public.article_companies ac WHERE ac.article_id = p_article_id AND ac.response_required
               AND (SELECT count(*) FROM public.article_responses r WHERE r.article_id = ac.article_id AND r.company_id = ac.company_id) <> 1)
    OR EXISTS (SELECT 1 FROM public.article_people ap WHERE ap.article_id = p_article_id AND ap.response_required
               AND (SELECT count(*) FROM public.article_responses r WHERE r.article_id = ap.article_id AND r.person_id = ap.person_id) <> 1) THEN
      b := array_append(b, 'missing_response_record'::text); END IF;
    IF p.id IS NOT NULL AND p.tier <> 'tier_a' AND NOT EXISTS (
         SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
         WHERE x.article_id = p_article_id AND x.source_id <> p.id
           AND s.tier IN ('tier_a','tier_b','tier_c') AND s.verification_status = 'verified'
           AND public.sources_independent(p.id, s.id)) THEN
      b := array_append(b, 'enhanced_requires_independent_source_or_tier_a_primary'::text); END IF;
  END IF;
  RETURN b;
END $function$;