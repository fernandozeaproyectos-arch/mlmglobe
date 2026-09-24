-- =====================================================================
-- 0007 ARTICLE GUARDS, RISK ENGINE, SIGNAL CONVERSION, SCHEDULERS
-- Routine stories publish fast on one adequate, publicly attributed source.
-- Extra requirements apply only to enhanced-risk stories.
-- =====================================================================

-- ---------- helpers ----------
CREATE OR REPLACE FUNCTION public.normalize_headline(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[[:punct:]‘’“”«»¿¡…–—]', '', 'g'), '\s+', ' ', 'g'))
$$;

CREATE OR REPLACE FUNCTION public.sources_independent(p_a uuid, p_b uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT a.id <> b.id
     AND NOT (a.company_id IS NOT NULL AND a.company_id = b.company_id)
     AND NOT (a.source_type IN ('official_site','newsroom','company_statement')
              AND b.source_type IN ('official_site','newsroom','company_statement'))
  FROM public.sources a, public.sources b WHERE a.id = p_a AND b.id = p_b
$$;

CREATE OR REPLACE FUNCTION public.article_transition_allowed(p_from public.article_state, p_to public.article_state)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_from
    WHEN 'draft'                THEN p_to IN ('pending_verification','in_review','retired')
    WHEN 'pending_verification' THEN p_to IN ('draft','in_review','retired')
    WHEN 'in_review'            THEN p_to IN ('draft','pending_verification','pending_translation','scheduled','published','retired')
    WHEN 'pending_translation'  THEN p_to IN ('in_review','scheduled','published','retired')
    WHEN 'scheduled'            THEN p_to IN ('in_review','published','retired')
    WHEN 'published'            THEN p_to IN ('corrected','retired')
    WHEN 'corrected'            THEN p_to IN ('retired')
    ELSE false END
$$;

-- Guard 18 forcing conditions (non-judgement triggers of enhanced risk).
CREATE OR REPLACE FUNCTION public.article_forcing_conditions(p_article_id uuid)
RETURNS text[] LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
                      WHERE x.article_id = p_article_id AND s.source_type IN ('regulator','court','securities_filing'))
         THEN 'regulator_court_or_filing_source' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.watch_signals w WHERE w.article_id = p_article_id AND w.requires_legal_review)
         THEN 'signal_requires_legal_review' END
  ], NULL)
$$;

CREATE OR REPLACE FUNCTION public.force_enhanced_risk(p_article_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.articles
     SET editorial_risk = 'enhanced', risk_reason = coalesce(nullif(btrim(risk_reason), ''), p_reason)
   WHERE id = p_article_id AND editorial_risk = 'routine';
END $$;

CREATE OR REPLACE FUNCTION public.article_fallback_image_resolves(p_article_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.article_topics at JOIN public.topics t ON t.id = at.topic_id
                 WHERE at.article_id = p_article_id AND t.active AND t.is_public AND t.fallback_image_id IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public.editorial_settings)
$$;

-- ---------- publication blockers (hard rules only) ----------
CREATE OR REPLACE FUNCTION public.article_publication_blockers(p_article_id uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE a public.articles; p public.sources; b text[] := '{}'; n int;
BEGIN
  SELECT * INTO a FROM public.articles WHERE id = p_article_id;
  IF NOT FOUND THEN RETURN ARRAY['article_not_found']; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = a.author_id AND active) THEN b := b || 'author_inactive'; END IF;
  IF btrim(coalesce(a.body_html, '')) = '' THEN b := b || 'empty_body'; END IF;

  -- primary source
  SELECT count(*) INTO n FROM public.article_sources WHERE article_id = p_article_id AND role = 'primary';
  IF n <> 1 THEN b := b || 'exactly_one_primary_source'; END IF;
  SELECT s.* INTO p FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
   WHERE x.article_id = p_article_id AND x.role = 'primary' LIMIT 1;
  IF a.primary_source_id IS DISTINCT FROM p.id THEN b := b || 'primary_source_mismatch'; END IF;
  IF p.id IS NOT NULL THEN
    IF p.verification_status <> 'verified' THEN b := b || 'primary_source_unverified'; END IF;
    IF p.tier NOT IN ('tier_a','tier_b','tier_c','tier_d') THEN b := b || 'primary_source_tier'; END IF;
  END IF;

  -- subject
  IF NOT (EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id)
       OR EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id)
       OR EXISTS (SELECT 1 FROM public.article_countries WHERE article_id = p_article_id)
       OR EXISTS (SELECT 1 FROM public.article_topics at JOIN public.topics t ON t.id = at.topic_id
                  WHERE at.article_id = p_article_id AND t.active AND t.is_public)) THEN
    b := b || 'no_subject';
  END IF;

  -- image
  IF a.featured_image_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.media_assets m WHERE m.id = a.featured_image_id
               AND btrim(coalesce(CASE a.article_language WHEN 'en' THEN m.alt_en ELSE m.alt_es END, '')) = '') THEN
      b := b || 'featured_image_alt_missing';
    END IF;
  ELSIF a.format = 'analysis' THEN
    b := b || 'analysis_requires_custom_image';
  ELSIF NOT public.article_fallback_image_resolves(p_article_id) THEN
    b := b || 'no_fallback_image';
  END IF;

  -- citations
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND s.tier = 'tier_e') THEN b := b || 'tier_e_attached'; END IF;
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND public.is_public_citation_role(x.role) AND s.verification_status = 'rejected') THEN
    b := b || 'rejected_public_citation'; END IF;
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND s.tier = 'tier_d'
               AND (s.source_title IS NULL OR btrim(s.source_title) = '' OR btrim(s.publication_name) = '')) THEN
    b := b || 'tier_d_citation_incomplete'; END IF;
  IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
             WHERE x.article_id = p_article_id AND s.tier = 'tier_d'
               AND public.normalize_headline(s.source_title) = public.normalize_headline(a.title)) THEN
    b := b || 'headline_not_original'; END IF;

  IF a.editorial_risk = 'routine' THEN
    IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
               WHERE x.article_id = p_article_id AND s.tier = 'tier_d' AND x.role NOT IN ('primary','attribution')) THEN
      b := b || 'tier_d_requires_public_citation_role'; END IF;
    IF cardinality(public.article_forcing_conditions(p_article_id)) > 0 THEN
      b := b || 'enhanced_risk_required'; END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
               WHERE x.article_id = p_article_id AND s.tier = 'tier_d' AND x.role NOT IN ('attribution','supporting')) THEN
      b := b || 'enhanced_tier_d_only_attribution_or_supporting'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.article_state_history h
                   WHERE h.article_id = p_article_id AND h.to_state = 'pending_verification') THEN
      b := b || 'enhanced_requires_pending_verification'; END IF;
    IF p.id IS NULL OR p.tier NOT IN ('tier_a','tier_b') THEN
      b := b || 'enhanced_primary_must_be_tier_a_or_b'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.article_companies WHERE article_id = p_article_id AND response_required)
       AND NOT EXISTS (SELECT 1 FROM public.article_people WHERE article_id = p_article_id AND response_required) THEN
      b := b || 'enhanced_requires_response_subject'; END IF;
    IF EXISTS (SELECT 1 FROM public.article_companies ac WHERE ac.article_id = p_article_id AND ac.response_required
               AND (SELECT count(*) FROM public.article_responses r WHERE r.article_id = ac.article_id AND r.company_id = ac.company_id) <> 1)
    OR EXISTS (SELECT 1 FROM public.article_people ap WHERE ap.article_id = p_article_id AND ap.response_required
               AND (SELECT count(*) FROM public.article_responses r WHERE r.article_id = ap.article_id AND r.person_id = ap.person_id) <> 1) THEN
      b := b || 'missing_response_record'; END IF;
    IF p.id IS NOT NULL AND p.tier <> 'tier_a' AND NOT EXISTS (
         SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
         WHERE x.article_id = p_article_id AND x.source_id <> p.id
           AND s.tier IN ('tier_a','tier_b','tier_c') AND s.verification_status = 'verified'
           AND public.sources_independent(p.id, s.id)) THEN
      b := b || 'enhanced_requires_independent_source_or_tier_a_primary'; END IF;
  END IF;
  RETURN b;
END $$;

-- Advisory only: never blocks, never changes state, never public.
CREATE OR REPLACE FUNCTION public.article_advisories(p_article_id uuid)
RETURNS text[] LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN a.featured_image_id IS NULL AND a.format <> 'analysis' THEN 'custom_image_recommended' END,
    CASE WHEN a.dek IS NULL OR btrim(a.dek) = '' THEN 'dek_missing' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM public.translations t WHERE a.id IN (t.source_article_id, t.target_article_id)) THEN 'translation_missing' END,
    CASE WHEN (SELECT count(*) FROM public.article_sources x WHERE x.article_id = a.id) < 2 THEN 'additional_context_source_recommended' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM public.article_countries c WHERE c.article_id = a.id) THEN 'country_link_optional' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM public.article_companies c WHERE c.article_id = a.id) THEN 'company_link_optional' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM public.article_people c WHERE c.article_id = a.id) THEN 'person_link_optional' END
  ], NULL) FROM public.articles a WHERE a.id = p_article_id
$$;

-- ---------- BEFORE write: sanitation, risk lowering, dates, transitions ----------
CREATE OR REPLACE FUNCTION public.tg_articles_write()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE f text[];
BEGIN
  NEW.body_html := public.sanitize_html(NEW.body_html);
  IF NOT public.is_safe_html(NEW.body_html) THEN
    RAISE EXCEPTION 'body_html contains scripts, inline handlers or unsafe URLs';
  END IF;
  IF NEW.dek IS NOT NULL AND NOT public.is_safe_html(NEW.dek) THEN RAISE EXCEPTION 'dek contains unsafe markup'; END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.risk_lowered_by := NULL; NEW.risk_lowered_at := NULL;
    IF NEW.published_at IS NOT NULL THEN RAISE EXCEPTION 'published_at is set only by the first publication'; END IF;
    RETURN NEW;
  END IF;

  -- Guard 21: lowering enhanced -> routine
  IF OLD.editorial_risk = 'enhanced' AND NEW.editorial_risk = 'routine' THEN
    IF length(btrim(coalesce(NEW.risk_reason, ''))) < 20 OR NEW.risk_reason IS NOT DISTINCT FROM OLD.risk_reason THEN
      RAISE EXCEPTION 'lowering editorial risk requires a new risk_reason of at least 20 characters';
    END IF;
    f := public.article_forcing_conditions(NEW.id);
    IF cardinality(f) > 0 THEN
      RAISE EXCEPTION 'editorial risk cannot be lowered while forcing conditions apply: %', f;
    END IF;
    NEW.risk_lowered_by := coalesce(auth.uid(), NEW.risk_lowered_by);
    IF NEW.risk_lowered_by IS NULL THEN RAISE EXCEPTION 'lowering editorial risk requires an identified editor'; END IF;
    NEW.risk_lowered_at := now();
  ELSIF OLD.editorial_risk = 'routine' AND NEW.editorial_risk = 'enhanced' THEN
    NEW.risk_lowered_by := NULL; NEW.risk_lowered_at := NULL;
  ELSE
    NEW.risk_lowered_by := OLD.risk_lowered_by; NEW.risk_lowered_at := OLD.risk_lowered_at;
  END IF;

  -- Guard 5: approved transitions only
  IF NEW.state <> OLD.state AND NOT public.article_transition_allowed(OLD.state, NEW.state) THEN
    RAISE EXCEPTION 'article transition % -> % is not allowed', OLD.state, NEW.state;
  END IF;

  -- Guard 4: scheduling and first publication
  IF NEW.state = 'scheduled' AND OLD.state <> 'scheduled' AND (NEW.scheduled_for IS NULL OR NEW.scheduled_for <= now()) THEN
    RAISE EXCEPTION 'scheduled requires a future scheduled_for';
  END IF;
  IF OLD.published_at IS NOT NULL THEN
    IF NEW.published_at IS DISTINCT FROM OLD.published_at THEN
      RAISE EXCEPTION 'published_at is immutable after first publication';
    END IF;
  ELSIF NEW.state = 'published' AND OLD.state <> 'published' THEN
    NEW.published_at := coalesce(NEW.published_at, now());
    IF NEW.published_at > now() THEN RAISE EXCEPTION 'published_at cannot be in the future'; END IF;
  ELSIF NEW.published_at IS NOT NULL THEN
    RAISE EXCEPTION 'published_at is set only by the first publication';
  END IF;

  -- Guard 15b on title edits
  IF NEW.title <> OLD.title AND EXISTS (
       SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
       WHERE x.article_id = NEW.id AND s.tier = 'tier_d'
         AND public.normalize_headline(s.source_title) = public.normalize_headline(NEW.title)) THEN
    RAISE EXCEPTION 'headline must be original: the article title reproduces the headline of an attached tier_d source';
  END IF;
  RETURN NEW;
END $$;

-- AFTER: publication guard + logged transitions (replaces previous body)
CREATE OR REPLACE FUNCTION public.tg_articles_state()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE b text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN RAISE EXCEPTION 'articles start in draft'; END IF;
    INSERT INTO public.article_state_history (article_id, from_state, to_state, changed_by, previous_snapshot)
    VALUES (NEW.id, NULL, NEW.state, auth.uid(), NULL);
    RETURN NULL;
  END IF;
  IF NEW.state IS DISTINCT FROM OLD.state THEN
    IF NEW.state IN ('scheduled','published','corrected') THEN
      b := public.article_publication_blockers(NEW.id);
      IF array_length(b, 1) > 0 THEN RAISE EXCEPTION 'article cannot enter state %: %', NEW.state, b; END IF;
    END IF;
    IF NEW.state = 'corrected' AND NOT EXISTS (SELECT 1 FROM public.article_corrections WHERE article_id = NEW.id) THEN
      RAISE EXCEPTION 'state corrected requires a recorded correction';
    END IF;
    INSERT INTO public.article_state_history (article_id, from_state, to_state, changed_by, previous_snapshot)
    VALUES (NEW.id, OLD.state, NEW.state, auth.uid(), to_jsonb(OLD));
  END IF;
  RETURN NULL;
END $$;

-- ---------- article_sources attach guard ----------
CREATE OR REPLACE FUNCTION public.tg_article_sources_attach()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE s public.sources; t text;
BEGIN
  SELECT * INTO s FROM public.sources WHERE id = NEW.source_id;
  IF s.tier = 'tier_e' THEN
    RAISE EXCEPTION 'tier_e sources can never be attached to an article; keep the lead in watch_signals';
  END IF;
  IF s.tier = 'tier_d' THEN
    IF NEW.role NOT IN ('primary','attribution','supporting') THEN
      RAISE EXCEPTION 'a tier_d source may only be attached as primary, attribution or supporting';
    END IF;
    SELECT title INTO t FROM public.articles WHERE id = NEW.article_id;
    IF public.normalize_headline(s.source_title) = public.normalize_headline(t) THEN
      RAISE EXCEPTION 'headline must be original: the article title reproduces the source headline "%"', s.source_title;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER article_sources_attach BEFORE INSERT OR UPDATE ON public.article_sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_article_sources_attach();

CREATE OR REPLACE FUNCTION public.tg_article_sources_force_risk()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.sources WHERE id = NEW.source_id AND source_type IN ('regulator','court','securities_filing')) THEN
    PERFORM public.force_enhanced_risk(NEW.article_id, 'Forced: a regulator, court or securities filing source is attached.');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER article_sources_force_risk AFTER INSERT OR UPDATE ON public.article_sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_article_sources_force_risk();

CREATE OR REPLACE FUNCTION public.tg_watch_signals_force_risk()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public.force_enhanced_risk(NEW.article_id, 'Forced: originating signal requires legal review.');
  RETURN NULL;
END $$;
CREATE TRIGGER watch_signals_force_risk AFTER INSERT OR UPDATE OF article_id, requires_legal_review ON public.watch_signals
  FOR EACH ROW WHEN (NEW.article_id IS NOT NULL AND NEW.requires_legal_review)
  EXECUTE FUNCTION public.tg_watch_signals_force_risk();

-- tier_e never reaches an article through responses or glossary either
CREATE OR REPLACE FUNCTION public.tg_no_tier_e_source()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.source_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sources WHERE id = NEW.source_id AND tier = 'tier_e') THEN
    RAISE EXCEPTION 'tier_e sources can never be attached to % rows', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER article_responses_no_tier_e BEFORE INSERT OR UPDATE ON public.article_responses
  FOR EACH ROW EXECUTE FUNCTION public.tg_no_tier_e_source();
CREATE TRIGGER glossary_terms_no_tier_e BEFORE INSERT OR UPDATE ON public.glossary_terms
  FOR EACH ROW EXECUTE FUNCTION public.tg_no_tier_e_source();

-- ---------- monitoring guards ----------
CREATE OR REPLACE FUNCTION public.tg_watchlist_items_normalize()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.normalized_url := public.normalize_url(NEW.url);
  IF NEW.normalized_url IS NULL THEN RAISE EXCEPTION 'watchlist url must be an http(s) URL'; END IF;
  NEW.normalized_hostname := public.normalize_hostname(NEW.normalized_url);
  IF TG_OP = 'UPDATE' THEN
    IF NEW.source_key <> OLD.source_key THEN RAISE EXCEPTION 'source_key is the stable import key and cannot change'; END IF;
    -- A changed URL keeps the row (same source_key) but must be re-verified in the same update.
    IF NEW.normalized_url <> OLD.normalized_url AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
      NEW.verification_status := 'unverified'; NEW.verified_by := NULL; NEW.verified_at := NULL;
      IF NEW.status = 'active' THEN NEW.status := 'paused'; END IF;
    END IF;
  END IF;
  IF NEW.status = 'active' AND NEW.verification_status = 'verified' AND NEW.cadence <> 'ad_hoc' THEN
    NEW.next_due_at := coalesce(NEW.last_checked_at, now()) + public.watch_cadence_interval(NEW.cadence);
  ELSE
    NEW.next_due_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE UNIQUE INDEX watchlist_items_logical_uniq ON public.watchlist_items (normalized_url, coalesce(query_template, ''))
  WHERE status <> 'retired';

CREATE OR REPLACE FUNCTION public.tg_watch_checks_item_active()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.watchlist_items WHERE id = NEW.watchlist_item_id
                 AND status = 'active' AND verification_status = 'verified') THEN
    RAISE EXCEPTION 'checks can only be recorded for active, verified watch items';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER watch_checks_item_active BEFORE INSERT ON public.watch_checks
  FOR EACH ROW EXECUTE FUNCTION public.tg_watch_checks_item_active();

-- ---------- signal conversion ----------
CREATE OR REPLACE FUNCTION public.convert_signal_to_article(
  p_signal_id uuid, p_article_id uuid, p_role public.source_role DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); sig public.watch_signals; item public.watchlist_items; art public.articles;
  src public.sources; canon text; r public.source_role; has_primary boolean;
BEGIN
  IF NOT public.has_active_role(uid, ARRAY['admin','editor','reviewer']::public.user_role[]) THEN
    RAISE EXCEPTION 'only an active editor or reviewer may convert signals' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO sig FROM public.watch_signals WHERE id = p_signal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'signal not found'; END IF;
  IF sig.status IN ('converted','discarded') THEN RAISE EXCEPTION 'signal already %', sig.status; END IF;
  SELECT * INTO item FROM public.watchlist_items WHERE id = sig.watchlist_item_id;
  PERFORM 1 FROM public.articles WHERE id = p_article_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'article not found'; END IF;

  -- Link first (preserves signal + check; may force enhanced risk via legal review).
  UPDATE public.watch_signals
     SET status = 'converted', article_id = p_article_id,
         triaged_by = coalesce(triaged_by, uid), triaged_at = coalesce(triaged_at, now())
   WHERE id = sig.id;

  IF item.tier = 'tier_e' THEN
    RETURN NULL;   -- lead stays only in watch_signals; no source, no attachment
  END IF;
  IF sig.url IS NULL THEN RAISE EXCEPTION 'signal has no URL to cite'; END IF;

  canon := public.normalize_url(sig.url);
  SELECT * INTO src FROM public.sources WHERE url = canon FOR UPDATE;
  IF FOUND THEN
    IF src.tier = 'tier_e' THEN RAISE EXCEPTION 'existing source for this URL is tier_e'; END IF;
    IF src.verification_status = 'rejected' THEN RAISE EXCEPTION 'existing source for this URL was rejected'; END IF;
    IF src.tier = 'tier_d' AND (src.source_title IS NULL OR btrim(src.source_title) = '') THEN
      UPDATE public.sources SET source_title = sig.headline WHERE id = src.id RETURNING * INTO src;
    END IF;
  ELSE
    INSERT INTO public.sources (company_id, url, normalized_hostname, publication_name, source_title, source_type, tier,
      published_date, retrieved_date, source_language, verification_status, verified_by, verified_at, created_by, updated_by)
    VALUES (coalesce(sig.company_id, item.company_id), canon, public.normalize_hostname(canon), item.label, sig.headline,
      item.source_type_on_conversion, item.tier, least(sig.observed_at::date, current_date), current_date,
      item.source_language, 'verified', uid, now(), uid, uid)
    RETURNING * INTO src;
  END IF;

  SELECT * INTO art FROM public.articles WHERE id = p_article_id;
  has_primary := EXISTS (SELECT 1 FROM public.article_sources WHERE article_id = p_article_id AND role = 'primary');
  IF src.tier IN ('tier_a','tier_b','tier_c') THEN
    r := coalesce(p_role, 'primary');
  ELSIF art.editorial_risk = 'enhanced' THEN
    r := coalesce(p_role, 'attribution');
    IF r NOT IN ('attribution','supporting') THEN
      RAISE EXCEPTION 'on an enhanced story a tier_d source attaches only as attribution or supporting';
    END IF;
  ELSE
    r := coalesce(p_role, CASE WHEN has_primary THEN 'attribution' ELSE 'primary' END::public.source_role);
    IF r NOT IN ('primary','attribution') THEN
      RAISE EXCEPTION 'on a routine story a tier_d source attaches as primary or attribution (public citation)';
    END IF;
  END IF;
  IF r = 'primary' AND has_primary THEN RAISE EXCEPTION 'article already has a primary source'; END IF;

  INSERT INTO public.article_sources (article_id, source_id, role, created_by, updated_by)
  VALUES (p_article_id, src.id, r, uid, uid)
  ON CONFLICT (article_id, source_id) DO NOTHING;
  IF r = 'primary' THEN
    UPDATE public.articles SET primary_source_id = src.id WHERE id = p_article_id;
  END IF;
  UPDATE public.watch_signals SET source_id = src.id WHERE id = sig.id;
  RETURN src.id;
END $$;
REVOKE ALL ON FUNCTION public.convert_signal_to_article(uuid, uuid, public.source_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.convert_signal_to_article(uuid, uuid, public.source_role) TO authenticated;

-- ---------- schedulers (privileged only; wired in the next block) ----------
CREATE OR REPLACE FUNCTION public.publish_due_articles(p_limit integer DEFAULT 100)
RETURNS TABLE (article_id uuid, published boolean, error text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a record;
BEGIN
  FOR a IN SELECT id, scheduled_for FROM public.articles
           WHERE state = 'scheduled' AND scheduled_for <= now()
           ORDER BY scheduled_for LIMIT p_limit FOR UPDATE SKIP LOCKED LOOP
    BEGIN
      UPDATE public.articles SET state = 'published', published_at = least(a.scheduled_for, now()) WHERE id = a.id;
      article_id := a.id; published := true; error := NULL; RETURN NEXT;
    EXCEPTION WHEN others THEN
      article_id := a.id; published := false; error := SQLERRM; RETURN NEXT;
    END;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.refresh_watch_next_due()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.watchlist_items w SET cadence = w.cadence
   WHERE w.next_due_at IS DISTINCT FROM (
     CASE WHEN w.status = 'active' AND w.verification_status = 'verified' AND w.cadence <> 'ad_hoc'
          THEN coalesce(w.last_checked_at, now()) + public.watch_cadence_interval(w.cadence) END)
      OR (w.status = 'active' AND w.last_checked_at IS NULL);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.publish_due_articles(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_watch_next_due() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_due_articles(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_watch_next_due() TO service_role;

-- ---------- eligibility indexes ----------
CREATE INDEX articles_scheduled_idx ON public.articles (scheduled_for) WHERE state = 'scheduled';
CREATE INDEX articles_published_lang_idx ON public.articles (article_language, published_at DESC) WHERE state IN ('published','corrected');
CREATE INDEX article_sources_article_role_idx ON public.article_sources (article_id, role);
CREATE INDEX article_topics_article_idx ON public.article_topics (article_id);
CREATE INDEX article_countries_article_idx ON public.article_countries (article_id);
CREATE INDEX article_companies_article_idx ON public.article_companies (article_id);
CREATE INDEX article_state_history_to_idx ON public.article_state_history (article_id, to_state);
CREATE INDEX topics_public_idx ON public.topics (id) WHERE active AND is_public;
CREATE INDEX watch_signals_article_idx ON public.watch_signals (article_id) WHERE article_id IS NOT NULL;
CREATE INDEX watch_signals_item_idx ON public.watch_signals (watchlist_item_id, observed_at DESC);
CREATE INDEX article_responses_article_idx ON public.article_responses (article_id);