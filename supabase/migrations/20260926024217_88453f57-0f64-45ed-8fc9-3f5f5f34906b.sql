-- 0023 Editorial safeguards: response workflow integrity + 48h wait/override, structured contact fields,
-- image-rights status (featured and fallback), explicit verification sign-off with material-change invalidation,
-- slug history + permanent redirects, dedicated editorial events (evidence retrieval, regeneration, workflow).

CREATE TYPE public.contact_method AS ENUM ('email','contact_form','phone','press_portal','other');
CREATE TYPE public.image_rights_status AS ENUM ('owned','licensed','official_press_confirmed','rights_not_confirmed');
CREATE TYPE public.verification_outcome AS ENUM ('completed','failed');

CREATE TABLE public.editorial_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  event_type text NOT NULL CHECK (event_type ~ '^[A-Z][A-Z_]{2,59}$'),
  actor_id uuid,
  article_id uuid,
  signal_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object')
);
GRANT SELECT ON public.editorial_events TO authenticated;
GRANT ALL ON public.editorial_events TO service_role;
ALTER TABLE public.editorial_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY events_read ON public.editorial_events FOR SELECT TO authenticated USING (private.role_in('{admin}'::public.user_role[]));
CREATE TRIGGER editorial_events_append_only BEFORE UPDATE OR DELETE ON public.editorial_events FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE INDEX editorial_events_article_idx ON public.editorial_events (article_id, occurred_at DESC);
CREATE INDEX editorial_events_type_idx ON public.editorial_events (event_type, occurred_at DESC);

CREATE FUNCTION private.log_event(p_type text, p_article uuid, p_signal uuid, p_details jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.editorial_events (event_type, actor_id, article_id, signal_id, details)
  VALUES (p_type, auth.uid(), p_article, p_signal, coalesce(p_details, '{}'::jsonb))
$$;
REVOKE ALL ON FUNCTION private.log_event(text, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.article_responses
  ADD COLUMN contact_method public.contact_method,
  ADD COLUMN contact_name text,
  ADD COLUMN contact_address text,
  ADD COLUMN wait_override_reason text,
  ADD COLUMN wait_override_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN wait_override_at timestamptz;

CREATE FUNCTION private.response_wait() RETURNS interval LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT interval '48 hours' $$;

CREATE FUNCTION private.tg_article_responses_workflow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_risk public.editorial_risk; v_role public.user_role := private.current_user_role();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.response_status <> 'requested' THEN
      RAISE EXCEPTION 'a response record must start as requested; % requires a recorded request first', NEW.response_status;
    END IF;
    IF NEW.requested_at IS NULL THEN RAISE EXCEPTION 'requested_at is required when recording a response request'; END IF;
    IF NEW.requested_at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'requested_at cannot be in the future'; END IF;
    NEW.received_at := NULL; NEW.wait_override_reason := NULL; NEW.wait_override_by := NULL; NEW.wait_override_at := NULL;
    PERFORM private.log_event('RESPONSE_REQUESTED', NEW.article_id, NULL, jsonb_build_object(
      'response_id', NEW.id, 'company_id', NEW.company_id, 'person_id', NEW.person_id, 'requested_at', NEW.requested_at, 'contact_method', NEW.contact_method));
    RETURN NEW;
  END IF;

  IF NEW.article_id <> OLD.article_id OR NEW.company_id IS DISTINCT FROM OLD.company_id OR NEW.person_id IS DISTINCT FROM OLD.person_id THEN
    RAISE EXCEPTION 'a response record cannot be moved to another article or subject';
  END IF;
  IF NEW.requested_at IS DISTINCT FROM OLD.requested_at THEN RAISE EXCEPTION 'requested_at is immutable once recorded'; END IF;

  IF NEW.response_status IS DISTINCT FROM OLD.response_status THEN
    IF NOT ((OLD.response_status = 'requested' AND NEW.response_status IN ('received','declined','no_response'))
         OR (OLD.response_status IN ('declined','no_response') AND NEW.response_status = 'received')) THEN
      RAISE EXCEPTION 'response transition % -> % is not allowed', OLD.response_status, NEW.response_status;
    END IF;
    IF NEW.response_status IN ('received','declined') THEN NEW.received_at := coalesce(NEW.received_at, now()); END IF;
    IF NEW.response_status = 'no_response' THEN
      NEW.received_at := NULL;
      SELECT a.editorial_risk INTO v_risk FROM public.articles a WHERE a.id = NEW.article_id;
      IF v_risk = 'enhanced' AND now() < OLD.requested_at + private.response_wait() THEN
        IF NEW.wait_override_reason IS NULL OR length(btrim(NEW.wait_override_reason)) < 15 THEN
          RAISE EXCEPTION 'no_response can be recorded only 48 hours after the request (requested %); an editor/admin override with a reason of at least 15 characters is required', OLD.requested_at;
        END IF;
        IF v_role IS NULL OR v_role NOT IN ('admin','editor') THEN
          RAISE EXCEPTION 'only an editor or admin may override the response waiting period';
        END IF;
        NEW.wait_override_reason := btrim(NEW.wait_override_reason);
        NEW.wait_override_by := auth.uid(); NEW.wait_override_at := now();
        PERFORM private.log_event('RESPONSE_WAIT_OVERRIDE', NEW.article_id, NULL, jsonb_build_object(
          'response_id', NEW.id, 'reason', NEW.wait_override_reason, 'requested_at', OLD.requested_at,
          'hours_elapsed', round(extract(epoch FROM now() - OLD.requested_at) / 3600, 2)));
      ELSE
        NEW.wait_override_reason := NULL; NEW.wait_override_by := NULL; NEW.wait_override_at := NULL;
      END IF;
    ELSE
      NEW.wait_override_reason := OLD.wait_override_reason; NEW.wait_override_by := OLD.wait_override_by; NEW.wait_override_at := OLD.wait_override_at;
    END IF;
    PERFORM private.log_event('RESPONSE_STATUS_CHANGED', NEW.article_id, NULL, jsonb_build_object(
      'response_id', NEW.id, 'from', OLD.response_status, 'to', NEW.response_status));
  ELSE
    NEW.wait_override_reason := OLD.wait_override_reason; NEW.wait_override_by := OLD.wait_override_by; NEW.wait_override_at := OLD.wait_override_at;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER article_responses_workflow BEFORE INSERT OR UPDATE ON public.article_responses
  FOR EACH ROW EXECUTE FUNCTION private.tg_article_responses_workflow();

ALTER TABLE public.media_assets
  ADD COLUMN rights_status public.image_rights_status NOT NULL DEFAULT 'rights_not_confirmed',
  ADD COLUMN image_source text;

CREATE FUNCTION public.media_publication_problems(p_media uuid, p_lang public.article_language, p_alt_override text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets; b text[] := '{}';
BEGIN
  SELECT * INTO m FROM public.media_assets WHERE id = p_media;
  IF NOT FOUND THEN RETURN ARRAY['image_missing']; END IF;
  IF m.rights_status NOT IN ('owned','licensed','official_press_confirmed') THEN b := b || 'image_rights_not_confirmed'::text; END IF;
  IF btrim(coalesce(m.image_source, '')) = '' THEN b := b || 'image_source_missing'::text; END IF;
  IF m.rights_status IN ('licensed','official_press_confirmed') AND btrim(coalesce(m.credit, '')) = '' THEN b := b || 'image_credit_missing'::text; END IF;
  IF btrim(coalesce(p_alt_override, CASE p_lang WHEN 'en' THEN m.alt_en ELSE m.alt_es END, '')) = '' THEN b := b || 'image_alt_missing'::text; END IF;
  RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.media_publication_problems(uuid, public.article_language, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.media_publication_problems(uuid, public.article_language, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.article_fallback_image_resolves(p_article_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  WITH a AS (SELECT article_language l FROM public.articles WHERE id = p_article_id)
  SELECT EXISTS (SELECT 1 FROM a, public.article_topics at JOIN public.topics t ON t.id = at.topic_id
                 WHERE at.article_id = p_article_id AND t.active AND t.is_public AND t.fallback_image_id IS NOT NULL
                   AND cardinality(public.media_publication_problems(t.fallback_image_id, a.l, NULL)) = 0)
      OR EXISTS (SELECT 1 FROM a, public.editorial_settings s
                 WHERE cardinality(public.media_publication_problems(s.default_article_image_id, a.l,
                         CASE a.l WHEN 'en' THEN s.fallback_alt_en ELSE s.fallback_alt_es END)) = 0)
$$;

CREATE FUNCTION public.content_fingerprint(p_title text, p_dek text, p_body text, p_primary uuid)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT md5(coalesce(p_title,'') || chr(31) || coalesce(p_dek,'') || chr(31) || coalesce(p_body,'') || chr(31) || coalesce(p_primary::text,''))
$$;

CREATE TABLE public.article_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  outcome public.verification_outcome NOT NULL,
  notes text NOT NULL CHECK (length(btrim(notes)) >= 10),
  content_fingerprint text NOT NULL,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
GRANT SELECT ON public.article_verifications TO authenticated;
GRANT ALL ON public.article_verifications TO service_role;
ALTER TABLE public.article_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY verifications_read ON public.article_verifications FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer}'::public.user_role[]) OR (private.role_in('{author}'::public.user_role[]) AND private.can_read_article(article_id)));
CREATE TRIGGER article_verifications_no_update BEFORE UPDATE ON public.article_verifications FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE INDEX article_verifications_article_idx ON public.article_verifications (article_id, verified_at DESC);

CREATE FUNCTION public.article_verification_state(p_article uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((
    SELECT CASE WHEN v.outcome = 'failed' THEN 'failed'
                WHEN v.content_fingerprint = public.content_fingerprint(a.title, a.dek, a.body_html, a.primary_source_id) THEN 'completed'
                ELSE 'invalidated' END
    FROM public.article_verifications v JOIN public.articles a ON a.id = v.article_id
    WHERE v.article_id = p_article ORDER BY v.verified_at DESC, v.id LIMIT 1), 'none')
$$;
REVOKE ALL ON FUNCTION public.article_verification_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.article_verification_state(uuid) TO authenticated, service_role;

CREATE FUNCTION public.complete_article_verification(p_article uuid, p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.articles; v uuid;
BEGIN
  IF private.current_user_role() IS NULL OR private.current_user_role() NOT IN ('admin','editor') THEN
    RAISE EXCEPTION 'only an active editor or admin may complete verification' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.articles WHERE id = p_article FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'article not found'; END IF;
  IF a.state <> 'pending_verification' THEN RAISE EXCEPTION 'verification can be completed only while the article is in pending verification (current: %)', a.state; END IF;
  IF length(btrim(coalesce(p_notes, ''))) < 10 THEN RAISE EXCEPTION 'verification notes of at least 10 characters are required'; END IF;
  INSERT INTO public.article_verifications (article_id, outcome, notes, content_fingerprint, verified_by)
  VALUES (a.id, 'completed', btrim(p_notes), public.content_fingerprint(a.title, a.dek, a.body_html, a.primary_source_id), auth.uid())
  RETURNING id INTO v;
  PERFORM private.log_event('VERIFICATION_COMPLETED', a.id, NULL, jsonb_build_object('verification_id', v));
  RETURN v;
END $$;

CREATE FUNCTION public.fail_article_verification(p_article uuid, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.articles; v uuid;
BEGIN
  IF private.current_user_role() IS NULL OR private.current_user_role() NOT IN ('admin','editor') THEN
    RAISE EXCEPTION 'only an active editor or admin may record a verification outcome' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.articles WHERE id = p_article FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'article not found'; END IF;
  IF a.state NOT IN ('pending_verification','in_review') THEN RAISE EXCEPTION 'verification can fail only from pending verification or in review (current: %)', a.state; END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'a failure reason of at least 10 characters is required'; END IF;
  INSERT INTO public.article_verifications (article_id, outcome, notes, content_fingerprint, verified_by)
  VALUES (a.id, 'failed', btrim(p_reason), public.content_fingerprint(a.title, a.dek, a.body_html, a.primary_source_id), auth.uid())
  RETURNING id INTO v;
  UPDATE public.articles SET state = 'draft' WHERE id = a.id;
  PERFORM private.log_event('VERIFICATION_FAILED', a.id, NULL, jsonb_build_object('verification_id', v, 'reason', btrim(p_reason)));
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.complete_article_verification(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fail_article_verification(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_article_verification(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fail_article_verification(uuid, text) TO authenticated;

CREATE FUNCTION private.tg_articles_verification_invalidate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v public.article_verifications;
BEGIN
  IF public.content_fingerprint(NEW.title, NEW.dek, NEW.body_html, NEW.primary_source_id)
     IS DISTINCT FROM public.content_fingerprint(OLD.title, OLD.dek, OLD.body_html, OLD.primary_source_id) THEN
    SELECT * INTO v FROM public.article_verifications WHERE article_id = NEW.id ORDER BY verified_at DESC, id LIMIT 1;
    IF FOUND AND v.outcome = 'completed' AND v.content_fingerprint = public.content_fingerprint(OLD.title, OLD.dek, OLD.body_html, OLD.primary_source_id) THEN
      PERFORM private.log_event('VERIFICATION_INVALIDATED', NEW.id, NULL, jsonb_build_object('verification_id', v.id, 'reason', 'material change to headline, dek, body or primary source'));
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER articles_verification_invalidate AFTER UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION private.tg_articles_verification_invalidate();

CREATE TABLE public.article_slug_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  article_language public.article_language NOT NULL,
  slug text NOT NULL CHECK (btrim(slug) <> ''),
  retired_at timestamptz NOT NULL DEFAULT now(),
  retired_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (article_language, slug)
);
GRANT SELECT ON public.article_slug_history TO anon, authenticated;
GRANT ALL ON public.article_slug_history TO service_role;
ALTER TABLE public.article_slug_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY slug_history_public ON public.article_slug_history FOR SELECT TO anon, authenticated USING (private.article_public(article_id));
CREATE POLICY slug_history_editorial ON public.article_slug_history FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer}'::public.user_role[]));
CREATE INDEX article_slug_history_article_idx ON public.article_slug_history (article_id);

CREATE FUNCTION private.tg_articles_slug_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.slug IS DISTINCT FROM OLD.slug THEN
    IF EXISTS (SELECT 1 FROM public.article_slug_history h
               WHERE h.article_language = NEW.article_language AND h.slug = NEW.slug AND h.article_id <> NEW.id) THEN
      RAISE EXCEPTION 'slug % is reserved as a previous address of another article', NEW.slug USING ERRCODE = '23505';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.slug IS DISTINCT FROM OLD.slug THEN
    DELETE FROM public.article_slug_history WHERE article_id = NEW.id AND article_language = NEW.article_language AND slug = NEW.slug;
    IF OLD.published_at IS NOT NULL THEN
      INSERT INTO public.article_slug_history (article_id, article_language, slug, retired_by)
      VALUES (OLD.id, OLD.article_language, OLD.slug, auth.uid());
      PERFORM private.log_event('ARTICLE_SLUG_CHANGED', NEW.id, NULL, jsonb_build_object('from', OLD.slug, 'to', NEW.slug));
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER articles_slug_history BEFORE INSERT OR UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION private.tg_articles_slug_history();

CREATE VIEW public.public_article_redirects WITH (security_invoker = true) AS
  SELECT h.article_language, h.slug AS old_slug, a.slug AS current_slug, a.nature
  FROM public.article_slug_history h JOIN public.articles a ON a.id = h.article_id
  WHERE a.state IN ('published','corrected') AND private.article_public(a.id);
GRANT SELECT ON public.public_article_redirects TO anon, authenticated;

CREATE FUNCTION public.record_article_regeneration(p_article uuid, p_previous_revision uuid, p_details jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.articles;
BEGIN
  IF private.current_user_role() IS NULL OR private.current_user_role() NOT IN ('admin','editor') THEN
    RAISE EXCEPTION 'only an editor or admin may record a regeneration' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.articles WHERE id = p_article;
  IF NOT FOUND THEN RAISE EXCEPTION 'article not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.article_revisions r WHERE r.id = p_previous_revision AND r.article_id = p_article) THEN
    RAISE EXCEPTION 'previous revision does not belong to this article';
  END IF;
  PERFORM private.log_event('ARTICLE_REGENERATED_FROM_EVIDENCE', a.id, NULL,
    coalesce(p_details, '{}'::jsonb) || jsonb_build_object('previous_revision_id', p_previous_revision,
      'current_fingerprint', public.content_fingerprint(a.title, a.dek, a.body_html, a.primary_source_id)));
END $$;
REVOKE ALL ON FUNCTION public.record_article_regeneration(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_article_regeneration(uuid, uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.article_publication_blockers(p_article_id uuid)
 RETURNS text[] LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE a public.articles; p public.sources; b text[] := '{}'; n int; x text; vs text;
BEGIN
  SELECT * INTO a FROM public.articles WHERE id = p_article_id;
  IF NOT FOUND THEN RETURN ARRAY['article_not_found']; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = a.author_id AND active) THEN b := array_append(b, 'author_inactive'::text); END IF;
  IF btrim(coalesce(a.body_html, '')) = '' THEN b := array_append(b, 'empty_body'::text); END IF;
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
    FOREACH x IN ARRAY public.media_publication_problems(a.featured_image_id, a.article_language, NULL) LOOP
      b := array_append(b, ('featured_' || x)::text);
    END LOOP;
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
    vs := public.article_verification_state(p_article_id);
    IF vs = 'invalidated' THEN b := array_append(b, 'verification_invalidated'::text);
    ELSIF vs <> 'completed' THEN b := array_append(b, 'verification_not_completed'::text); END IF;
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
    IF EXISTS (SELECT 1 FROM public.article_responses r WHERE r.article_id = p_article_id AND r.response_status = 'requested') THEN
      b := array_append(b, 'response_pending'::text); END IF;
    IF p.id IS NOT NULL AND p.tier <> 'tier_a' AND NOT EXISTS (
         SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
         WHERE x.article_id = p_article_id AND x.source_id <> p.id
           AND s.tier IN ('tier_a','tier_b','tier_c') AND s.verification_status = 'verified'
           AND public.sources_independent(p.id, s.id)) THEN
      b := array_append(b, 'enhanced_requires_independent_source_or_tier_a_primary'::text); END IF;
  END IF;
  RETURN b;
END $function$;