-- =====================================================================
-- Block 4 repeatable security tests: roles, RLS, grants, public views.
-- Run as postgres (SQL runner). Each case runs in its own sub-transaction
-- as the real database role (anon / authenticated) with JWT claims set,
-- so RLS and column grants are enforced exactly as through the Data API.
-- Everything is ROLLED BACK at the end.
-- =====================================================================
BEGIN;
SET LOCAL client_min_messages = warning;

CREATE TEMP TABLE t_ids (key text PRIMARY KEY, v uuid NOT NULL);
CREATE TEMP TABLE t_results (n serial, area text, who text, name text, ok boolean, detail text);

CREATE FUNCTION pg_temp.id(k text) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE r uuid;
BEGIN
  SELECT v INTO r FROM t_ids WHERE key = k;
  IF r IS NULL THEN r := gen_random_uuid(); INSERT INTO t_ids VALUES (k, r); END IF;
  RETURN r;
END $f$;

-- Replace @@key@@ tokens with uuid literals so bodies never call pg_temp while role-switched.
CREATE FUNCTION pg_temp.sub(p text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE m text[]; out text := p;
BEGIN
  FOR m IN SELECT regexp_matches(p, '@@([a-z0-9_]+)@@', 'g') LOOP
    out := replace(out, '@@' || m[1] || '@@', quote_literal(pg_temp.id(m[1])::text) || '::uuid');
  END LOOP;
  RETURN out;
END $f$;

-- who: 'system' (postgres, no JWT), 'anon', or a user key (authenticated with that sub).
CREATE FUNCTION pg_temp.chk(p_area text, p_who text, p_name text, p_body text, p_expect text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $f$
DECLARE err text; body text := pg_temp.sub(p_body); uid text;
BEGIN
  IF p_who NOT IN ('system','anon') THEN uid := pg_temp.id(p_who)::text; END IF;
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
    PERFORM set_config('request.jwt.claims',
      CASE WHEN uid IS NULL THEN '' ELSE json_build_object('sub', uid, 'role', 'authenticated')::text END, true);
    IF p_who = 'anon' THEN EXECUTE 'SET LOCAL ROLE anon';
    ELSIF p_who <> 'system' THEN EXECUTE 'SET LOCAL ROLE authenticated'; END IF;
    EXECUTE 'DO $body$ DECLARE n bigint; BEGIN ' || body || ' END $body$';
    EXECUTE 'RESET ROLE';
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    IF p_expect IS NOT NULL THEN RAISE EXCEPTION '__expected_error_not_raised__'; END IF;
  EXCEPTION WHEN assert_failure OR others THEN
    err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO t_results (area, who, name, ok, detail) VALUES (p_area, p_who, p_name,
    CASE WHEN p_expect IS NULL THEN err IS NULL
         ELSE err IS NOT NULL AND err <> '__expected_error_not_raised__' AND err ~* p_expect END,
    coalesce(err, 'ok'));
END $f$;

-- =====================================================================
-- FIXTURES (as system)
-- =====================================================================
SELECT pg_temp.chk('fixtures', 'system', 'users, profiles, desks, authors', $q$
  INSERT INTO auth.users (id, instance_id, aud, role, email)
  SELECT v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', key || '@block4.test.invalid'
  FROM (VALUES ('u_admin', @@u_admin@@), ('u_editor', @@u_editor@@), ('u_author', @@u_author@@), ('u_author2', @@u_author2@@),
               ('u_reviewer', @@u_reviewer@@), ('u_translator', @@u_translator@@), ('u_commercial', @@u_commercial@@),
               ('u_inactive', @@u_inactive@@), ('u_norole', @@u_norole@@)) x(key, v);
  INSERT INTO public.profiles (id, full_name, role, active) VALUES
    (@@u_admin@@, 'Admin', 'admin', true), (@@u_editor@@, 'Editor', 'editor', true),
    (@@u_author@@, 'Author A', 'author', true), (@@u_author2@@, 'Author B', 'author', true),
    (@@u_reviewer@@, 'Reviewer', 'reviewer', true), (@@u_translator@@, 'Translator', 'translator', true),
    (@@u_commercial@@, 'Commercial', 'commercial', true), (@@u_inactive@@, 'Inactive editor', 'editor', false),
    (@@u_norole@@, 'Pending', NULL, false);
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (@@u_author@@, 'latam');
  INSERT INTO public.authors (id, profile_id, display_name, slug, is_public) VALUES
    (@@au_a@@, @@u_author@@, 'Zsec Author A', 'zsec-author-a', true),
    (@@au_b@@, @@u_author2@@, 'Zsec Author B', 'zsec-author-b', true),
    (@@au_house@@, NULL, 'Zsec Partner Desk', 'zsec-partner-desk', true);
$q$);

SELECT pg_temp.chk('fixtures', 'system', 'companies, domains, evidence, public company', $q$
  INSERT INTO public.companies (id, legal_name, slug, founded_year, category, origin_country_id) VALUES
    (@@c_pub@@, 'Zsec Public Co', 'zsec-pub', 1999, 'nutrition', (SELECT id FROM public.countries WHERE iso_code = 'US')),
    (@@c_priv@@, 'Zsec Private Co', 'zsec-priv', 2001, 'beauty', NULL);
  INSERT INTO public.company_domains (company_id, normalized_domain, domain_type, status, evidence_url, verified_at, verified_by) VALUES
    (@@c_pub@@, 'zsec-pub.example', 'corporate', 'verified', 'https://internal-review.example/pub', now(), @@u_reviewer@@),
    (@@c_priv@@, 'zsec-priv.example', 'corporate', 'verified', 'https://internal-review.example/priv', now(), @@u_reviewer@@);
  INSERT INTO public.sources (id, company_id, url, normalized_hostname, publication_name, source_title, source_type, tier,
    source_language, verification_status, verified_by, verified_at, internal_notes) VALUES
    (@@s_reg@@, @@c_pub@@, 'https://registry-zsec.example/pub', 'x', 'State Registry', 'Registry entry', 'business_registry', 'tier_a',
     'en', 'verified', @@u_reviewer@@, now(), 'SECRET REGISTRY NOTE'),
    (@@s_trade@@, NULL, 'https://trade-zsec.example/story', 'x', 'Trade Weekly', 'Zsec trade headline', 'media', 'tier_d',
     'en', 'verified', @@u_reviewer@@, now(), 'SECRET TRADE NOTE'),
    (@@s_media@@, NULL, 'https://daily-zsec.example/piece', 'x', 'Daily Business', 'Zsec roundup', 'media', 'tier_c',
     'en', 'verified', @@u_reviewer@@, now(), NULL),
    (@@s_hidden@@, NULL, 'https://hidden-zsec.example/draft', 'x', 'Hidden Wire', 'Draft-only source', 'media', 'tier_c',
     'en', 'verified', @@u_reviewer@@, now(), 'SECRET DRAFT NOTE'),
    (@@s_unv@@, NULL, 'https://unv-zsec.example/x', 'x', 'Unverified Daily', 'Pending check', 'media', 'tier_c',
     'en', 'unverified', NULL, NULL, NULL);
  INSERT INTO public.company_fact_sources (company_id, field_key, source_id) VALUES (@@c_pub@@, 'legal_name', @@s_reg@@);
  UPDATE public.companies SET is_public = true WHERE id = @@c_pub@@;
$q$);

SELECT pg_temp.chk('fixtures', 'system', 'topics, media, people, articles, publication', $q$
  INSERT INTO public.topics (id, name_en, name_es, slug_en, slug_es, active, is_public) VALUES
    (@@t_pub@@, 'Zsec Industry', 'Zsec Industria', 'zsec-industry', 'zsec-industria', true, true);
  -- 0023: fixture image carries confirmed rights and a recorded source (same model as block5)
  INSERT INTO public.media_assets (id, storage_path, rights_basis, rights_status, image_source, rights_internal_notes, alt_en, alt_es, mime_type) VALUES
    (@@img_pub@@, 'zsec/pub.jpg', 'owned', 'owned', 'MLM Globe test fixture', 'SECRET RIGHTS NOTE', 'Distribution hub', 'Centro de distribución', 'image/jpeg');
  INSERT INTO public.people (id, full_name, slug, person_type) VALUES
    (@@pp1@@, 'Zsec Person One', 'zsec-p1', 'executive'), (@@pp2@@, 'Zsec Person Two', 'zsec-p2', 'field_leader');
  -- published editorial article with a tier_d primary
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, author_id, featured_image_id, risk_reason)
  VALUES (@@a_pub@@, 'en', 'Zsec opens a new regional hub', 'zsec-pub-article', '<p>Body.</p>', 'news', 'editorial', @@au_a@@, @@img_pub@@, 'INTERNAL RISK NOTE');
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (@@a_pub@@, @@s_trade@@, 'primary');
  UPDATE public.articles SET primary_source_id = @@s_trade@@ WHERE id = @@a_pub@@;
  INSERT INTO public.article_topics (article_id, topic_id) VALUES (@@a_pub@@, @@t_pub@@);
  UPDATE public.articles SET state = 'in_review' WHERE id = @@a_pub@@;
  UPDATE public.articles SET state = 'published' WHERE id = @@a_pub@@;
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (@@a_pub@@, @@c_pub@@, false);
  INSERT INTO public.article_people (article_id, person_id) VALUES (@@a_pub@@, @@pp1@@);
  UPDATE public.people SET is_public = true WHERE id = @@pp1@@;
  -- published partner article
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, partner_type, author_id, featured_image_id)
  VALUES (@@a_partner@@, 'en', 'Zsec sponsor spotlight', 'zsec-partner-article', '<p>Sponsored.</p>', 'news', 'partner', 'sponsored_article', @@au_house@@, @@img_pub@@);
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (@@a_partner@@, @@s_media@@, 'primary');
  UPDATE public.articles SET primary_source_id = @@s_media@@ WHERE id = @@a_partner@@;
  INSERT INTO public.article_topics (article_id, topic_id) VALUES (@@a_partner@@, @@t_pub@@);
  UPDATE public.articles SET state = 'in_review' WHERE id = @@a_partner@@;
  UPDATE public.articles SET state = 'published' WHERE id = @@a_partner@@;
  -- drafts
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, author_id) VALUES
    (@@a_draft@@, 'en', 'Zsec draft by A', 'zsec-draft-a', '<p>Draft.</p>', 'news', 'editorial', @@au_a@@),
    (@@a_draft_b@@, 'en', 'Zsec draft by B', 'zsec-draft-b', '<p>Draft.</p>', 'news', 'editorial', @@au_b@@);
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (@@a_draft@@, @@s_hidden@@, 'supporting');
  INSERT INTO public.article_corrections (article_id, correction_text) VALUES (@@a_pub@@, 'Zsec corrected the hub location.');
  INSERT INTO public.glossary_terms (id, term_language, term, slug, definition_html) VALUES
    (@@g1@@, 'en', 'Zsec downline', 'zsec-downline', '<p>Definition.</p>');
$q$);

SELECT pg_temp.chk('fixtures', 'system', 'monitoring and person ranking', $q$
  INSERT INTO public.watchlist_items (id, source_key, label, kind, source_type_on_conversion, url, normalized_url, normalized_hostname,
    tier, company_id, source_language, cadence, desk, status, verification_status, verified_by, verified_at)
  VALUES (@@w1@@, 'zsec-w1', 'Zsec newsroom', 'company_newsroom', 'newsroom', 'https://zsec-pub.example/news', 'x', 'x',
    'tier_b', @@c_pub@@, 'en', 'daily', 'latam', 'active', 'verified', @@u_reviewer@@, now());
  INSERT INTO public.watch_checks (id, watchlist_item_id, result) VALUES (@@wc1@@, @@w1@@, 'findings');
  INSERT INTO public.watch_signals (id, watch_check_id, watchlist_item_id, headline, url, assigned_desk) VALUES
    (@@sig_latam@@, @@wc1@@, @@w1@@, 'Zsec latam lead', 'https://zsec-pub.example/news/1', 'latam'),
    (@@sig_dir@@, @@wc1@@, @@w1@@, 'Zsec direction lead', 'https://zsec-pub.example/news/2', 'direction');
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction,
    periodicity, normalization_method, allowed_source_tiers)
  VALUES ('zsec_markets', 'Markets', 'Mercados', 'Operating markets', 'Mercados', 'count', 'higher', 'annual', 'min_max', '{tier_a,tier_b,tier_c}');
  INSERT INTO public.metric_snapshots (id, metric_key, person_id, value, captured_at, source_id, figure_basis, methodology_version)
  VALUES (@@ms_p2@@, 'zsec_markets', @@pp2@@, 4, '2026-03-31', @@s_media@@, 'company_reported', 'v1');
  INSERT INTO public.ranking_methodologies (id, slug, version, name_en, name_es, description_en, description_es)
  VALUES (@@meth@@, 'zsec-leaders-method', '2026.1', 'Leaders', 'Líderes', 'Weighted sum', 'Suma ponderada');
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind, cutoff_date)
  VALUES (@@ed@@, @@meth@@, 'zsec-leaders-2026', 'Leaders 2026', 'Líderes 2026', 'person', '2026-06-30');
  INSERT INTO public.ranking_entries (id, edition_id, position, person_id) VALUES (@@e_p2@@, @@ed@@, 1, @@pp2@@);
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution)
  VALUES (@@e_p2@@, @@ms_p2@@, 4, 1, 1, 1);
  INSERT INTO public.ranking_entry_sources (entry_id, source_id) VALUES (@@e_p2@@, @@s_media@@);
  UPDATE public.ranking_editions SET state = 'in_review' WHERE id = @@ed@@;
  UPDATE public.ranking_editions SET state = 'published' WHERE id = @@ed@@;
  UPDATE public.people SET is_public = true WHERE id = @@pp2@@;
  INSERT INTO public.ranking_corrections (edition_id, internal_reason, public_note)
  VALUES (@@ed@@, 'INTERNAL CORRECTION REASON', 'Zsec public correction note.');
$q$);

-- =====================================================================
-- STRUCTURE: privileged helpers are not in an exposed schema
-- =====================================================================
SELECT pg_temp.chk('structure', 'system', 'no SECURITY DEFINER function in public', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'public' AND p.prosecdef), 'definer in public';
$q$);
SELECT pg_temp.chk('structure', 'system', 'every private function is definer with search_path empty', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'private'
    AND NOT (p.prosecdef AND p.proconfig @> ARRAY['search_path=""'])), 'unhardened private fn';
$q$);
SELECT pg_temp.chk('structure', 'system', 'PUBLIC has no EXECUTE on any private function', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'private'
    AND has_function_privilege('public', p.oid, 'EXECUTE')), 'public execute';
$q$);
SELECT pg_temp.chk('structure', 'system', 'every public view is security_invoker', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind = 'v'
    AND NOT coalesce(c.reloptions @> ARRAY['security_invoker=true'], false)), 'definer view';
$q$);
SELECT pg_temp.chk('structure', 'system', 'no view uses SELECT *', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND definition ~ 'SELECT\s+\*'), 'select star';
$q$);
SELECT pg_temp.chk('structure', 'system', 'RLS enabled on every public table', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity), 'rls off';
$q$);
SELECT pg_temp.chk('structure', 'system', 'anon holds no INSERT/UPDATE/DELETE on any public table', $q$
  ASSERT NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind = 'r'
    AND (has_table_privilege('anon', c.oid, 'INSERT') OR has_table_privilege('anon', c.oid, 'UPDATE') OR has_table_privilege('anon', c.oid, 'DELETE'))), 'anon write';
$q$);

-- =====================================================================
-- ANONYMOUS
-- =====================================================================
SELECT pg_temp.chk('anon', 'anon', 'published editorial article visible in view with author and dates', $q$
  ASSERT (SELECT count(*) FROM public.public_editorial_articles WHERE slug = 'zsec-pub-article' AND author_slug = 'zsec-author-a'
          AND published_at IS NOT NULL AND updated_at IS NOT NULL AND has_corrections IS NOT NULL) = 1, 'missing';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'drafts invisible in view and base table', $q$
  ASSERT (SELECT count(*) FROM public.public_editorial_articles WHERE slug LIKE 'zsec-draft%') = 0, 'view leak';
  ASSERT (SELECT count(*) FROM public.articles WHERE slug LIKE 'zsec-draft%') = 0, 'base leak';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'partner articles only in the partner dataset, with disclosure', $q$
  ASSERT (SELECT count(*) FROM public.public_editorial_articles WHERE slug = 'zsec-partner-article') = 0, 'in editorial';
  ASSERT (SELECT count(*) FROM public.public_partner_articles WHERE slug = 'zsec-partner-article' AND is_partner_content
          AND partner_disclosure = 'Partner content') = 1, 'no disclosure';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'tier_d primary citation always in public citations', $q$
  ASSERT (SELECT count(*) FROM public.public_article_sources WHERE article_slug = 'zsec-pub-article' AND is_primary
          AND publication_name = 'Trade Weekly') = 1, 'tier_d primary missing';
  ASSERT (SELECT primary_source_publication FROM public.public_editorial_articles WHERE slug = 'zsec-pub-article') = 'Trade Weekly', 'inline';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'public correction notes visible', $q$
  ASSERT (SELECT count(*) FROM public.public_article_corrections WHERE article_slug = 'zsec-pub-article') = 1, 'missing';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'draft-only source not reachable via base table', $q$
  ASSERT (SELECT count(*) FROM public.sources WHERE publication_name = 'Hidden Wire') = 0, 'hidden source leak';
  ASSERT (SELECT count(*) FROM public.sources WHERE publication_name = 'Trade Weekly') = 1, 'public source missing';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'articles.risk_reason denied [negative]', $q$ PERFORM risk_reason FROM public.articles; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'articles.editorial_risk denied [negative]', $q$ PERFORM editorial_risk FROM public.articles; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'articles.created_by denied [negative]', $q$ PERFORM created_by FROM public.articles; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'sources.internal_notes denied [negative]', $q$ PERFORM internal_notes FROM public.sources; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'sources.verified_by denied [negative]', $q$ PERFORM verified_by FROM public.sources; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'sources.tier/verification denied [negative]', $q$ PERFORM verification_status FROM public.sources; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'media rights_internal_notes denied [negative]', $q$ PERFORM rights_internal_notes FROM public.media_assets; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'domain evidence_url / verified_by denied [negative]', $q$ PERFORM evidence_url FROM public.company_domains; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'article_companies.response_required denied [negative]', $q$ PERFORM response_required FROM public.article_companies; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'companies fact columns denied on base table [negative]', $q$ PERFORM founded_year FROM public.companies; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'ranking_corrections.internal_reason denied [negative]', $q$ PERFORM internal_reason FROM public.ranking_corrections; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'ranking_corrections.previous_snapshot denied [negative]', $q$ PERFORM previous_snapshot FROM public.ranking_corrections; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'article_corrections.previous_snapshot denied [negative]', $q$ PERFORM previous_snapshot FROM public.article_corrections; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'article_responses denied [negative]', $q$ PERFORM 1 FROM public.article_responses; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'article_state_history denied [negative]', $q$ PERFORM 1 FROM public.article_state_history; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'editorial_activity_log denied [negative]', $q$ PERFORM 1 FROM public.editorial_activity_log; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'profiles denied [negative]', $q$ PERFORM 1 FROM public.profiles; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'profile_desks denied [negative]', $q$ PERFORM 1 FROM public.profile_desks; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'editorial_settings denied [negative]', $q$ PERFORM 1 FROM public.editorial_settings; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'watchlist_items denied [negative]', $q$ PERFORM 1 FROM public.watchlist_items; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'watch_checks denied [negative]', $q$ PERFORM 1 FROM public.watch_checks; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'watch_signals denied [negative]', $q$ PERFORM 1 FROM public.watch_signals; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'internal regularization view denied [negative]', $q$ PERFORM 1 FROM public.internal_companies_needing_regularization; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'insert article denied [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, body_html, format, nature, author_id) VALUES ('en', 'x', 'zsec-x', '<p>x</p>', 'news', 'editorial', @@au_a@@);
$q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'update company denied [negative]', $q$ UPDATE public.companies SET slug = 'hijack'; $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'private.current_user_role not executable [negative]', $q$ PERFORM private.current_user_role(); $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'private.ensure_my_profile not executable [negative]', $q$ PERFORM private.ensure_my_profile('x'); $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'public.ensure_my_profile not executable [negative]', $q$ PERFORM public.ensure_my_profile('x'); $q$, 'permission denied');
SELECT pg_temp.chk('anon', 'anon', 'public company shows evidenced facts only', $q$
  ASSERT (SELECT legal_name FROM public.public_companies WHERE slug = 'zsec-pub') = 'Zsec Public Co', 'legal name';
  ASSERT (SELECT founded_year IS NULL AND category IS NULL FROM public.public_companies WHERE slug = 'zsec-pub'), 'unevidenced fact shown';
  ASSERT (SELECT count(*) FROM public.public_companies WHERE slug = 'zsec-priv') = 0, 'private company shown';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'fact evidence is the policy-satisfying source, never a domain review', $q$
  ASSERT (SELECT count(*) FROM public.public_company_fact_evidence WHERE company_slug = 'zsec-pub' AND field_key = 'legal_name'
          AND publication_name = 'State Registry') = 1, 'evidence missing';
  ASSERT (SELECT count(*) FROM public.public_company_fact_evidence WHERE url LIKE '%internal-review%') = 0, 'domain review as evidence';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'verified domain of public company visible; private company domain hidden', $q$
  ASSERT (SELECT count(*) FROM public.public_company_domains WHERE normalized_domain = 'zsec-pub.example') = 1, 'missing';
  ASSERT (SELECT count(*) FROM public.company_domains WHERE normalized_domain = 'zsec-priv.example') = 0, 'private leak';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'article relations, authors, topics visible', $q$
  ASSERT (SELECT count(*) FROM public.public_article_companies WHERE article_slug = 'zsec-pub-article' AND company_slug = 'zsec-pub') = 1, 'company link';
  ASSERT (SELECT count(*) FROM public.public_article_people WHERE person_slug = 'zsec-p1') = 1, 'person link';
  ASSERT (SELECT count(*) FROM public.public_authors WHERE slug = 'zsec-author-a') = 1, 'author';
  ASSERT (SELECT count(*) FROM public.public_topics WHERE slug_en = 'zsec-industry') = 1, 'topic';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'published ranking with methodology, breakdown and public note', $q$
  ASSERT (SELECT count(*) FROM public.public_rankings WHERE slug = 'zsec-leaders-2026' AND methodology_slug = 'zsec-leaders-method') = 1, 'edition';
  ASSERT (SELECT count(*) FROM public.public_ranking_entries WHERE edition_slug = 'zsec-leaders-2026' AND person_slug = 'zsec-p2') = 1, 'entry';
  ASSERT (SELECT count(*) FROM public.public_ranking_entry_metrics WHERE edition_slug = 'zsec-leaders-2026' AND contribution = 1) = 1, 'breakdown';
  ASSERT (SELECT count(*) FROM public.public_ranking_corrections WHERE public_note = 'Zsec public correction note.') = 1, 'note';
$q$);
SELECT pg_temp.chk('anon', 'anon', 'both people public before retirement/archival', $q$
  ASSERT (SELECT count(*) FROM public.public_people WHERE slug IN ('zsec-p1','zsec-p2')) = 2, 'people';
$q$);

-- =====================================================================
-- PROFILES, ROLES AND DESKS
-- =====================================================================
SELECT pg_temp.chk('profiles', 'u_norole', 'role-null user sees only own profile', $q$
  ASSERT (SELECT count(*) FROM public.profiles) = 1, 'more than own';
  ASSERT (SELECT id FROM public.profiles) = @@u_norole@@, 'not own';
$q$);
SELECT pg_temp.chk('profiles', 'u_norole', 'role-null user sees no editorial data', $q$
  ASSERT (SELECT count(*) FROM public.articles) = 0, 'articles';
  ASSERT (SELECT count(*) FROM public.companies) = 0, 'companies';
  ASSERT (SELECT count(*) FROM public.sources) = 0, 'sources';
  ASSERT (SELECT count(*) FROM public.watch_signals) = 0, 'signals';
  ASSERT (SELECT count(*) FROM public.profile_desks) = 0, 'desks';
$q$);
SELECT pg_temp.chk('profiles', 'u_norole', 'ensure_my_profile returns access-pending state', $q$
  ASSERT (SELECT role IS NULL AND NOT active FROM public.ensure_my_profile('Pending')), 'state';
$q$);
SELECT pg_temp.chk('profiles', 'u_norole', 'self-activation blocked [negative]', $q$
  UPDATE public.profiles SET active = true WHERE id = @@u_norole@@;
$q$, 'only an administrator');
SELECT pg_temp.chk('profiles', 'u_norole', 'self role grant blocked [negative]', $q$
  UPDATE public.profiles SET role = 'admin' WHERE id = @@u_norole@@;
$q$, 'only an administrator');
SELECT pg_temp.chk('profiles', 'u_norole', 'direct profile insert denied [negative]', $q$
  INSERT INTO public.profiles (id, role, active) VALUES (gen_random_uuid(), 'admin', true);
$q$, 'permission denied');
SELECT pg_temp.chk('profiles', 'u_inactive', 'inactive editor has no editorial access', $q$
  ASSERT (SELECT count(*) FROM public.companies) = 0, 'companies';
  ASSERT (SELECT count(*) FROM public.articles) = 0, 'articles';
  UPDATE public.companies SET category = 'x'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'updated';
$q$);
SELECT pg_temp.chk('profiles', 'u_inactive', 'inactive editor cannot insert articles [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, body_html, format, nature, author_id) VALUES ('en', 'x', 'zsec-inact', '<p>x</p>', 'news', 'editorial', @@au_a@@);
$q$, 'row-level security');
SELECT pg_temp.chk('profiles', 'u_editor', 'editor cannot self-escalate to admin [negative]', $q$
  UPDATE public.profiles SET role = 'admin' WHERE id = @@u_editor@@;
$q$, 'only an administrator');
SELECT pg_temp.chk('profiles', 'u_editor', 'editor cannot edit another profile (0 rows)', $q$
  UPDATE public.profiles SET full_name = 'x' WHERE id = @@u_author@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'edited';
$q$);
SELECT pg_temp.chk('profiles', 'u_editor', 'editor can list profiles', $q$
  ASSERT (SELECT count(*) FROM public.profiles WHERE full_name IS NOT NULL) >= 9, 'list';
$q$);
SELECT pg_temp.chk('profiles', 'u_author', 'author sees only own profile', $q$
  ASSERT (SELECT count(*) FROM public.profiles) = 1, 'list';
$q$);
SELECT pg_temp.chk('profiles', 'u_author', 'user may rename self', $q$
  UPDATE public.profiles SET full_name = 'Author A renamed' WHERE id = @@u_author@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'rename';
$q$);
SELECT pg_temp.chk('desks', 'u_editor', 'editor cannot add desks [negative]', $q$
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (@@u_editor@@, 'direction');
$q$, 'row-level security|only an administrator');
SELECT pg_temp.chk('desks', 'u_author', 'author cannot add own desk [negative]', $q$
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (@@u_author@@, 'direction');
$q$, 'row-level security|only an administrator');
SELECT pg_temp.chk('desks', 'u_editor', 'editor cannot change or delete desks (0 rows)', $q$
  UPDATE public.profile_desks SET active = false; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'updated';
  DELETE FROM public.profile_desks; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'deleted';
$q$);
SELECT pg_temp.chk('desks', 'u_author', 'author sees own desk only', $q$
  ASSERT (SELECT count(*) FROM public.profile_desks) = 1, 'desks';
$q$);
SELECT pg_temp.chk('desks', 'u_admin', 'admin adds a desk', $q$
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (@@u_reviewer@@, 'legal_compliance');
$q$);
SELECT pg_temp.chk('profiles', 'u_admin', 'admin activates and assigns a role', $q$
  UPDATE public.profiles SET role = 'translator', active = true WHERE id = @@u_norole@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'admin';
$q$);
SELECT pg_temp.chk('profiles', 'u_admin', 'admin reads activity log; editor cannot', $q$
  ASSERT (SELECT count(*) FROM public.editorial_activity_log) > 0, 'admin log';
$q$);
SELECT pg_temp.chk('profiles', 'u_editor', 'editor sees no activity log rows', $q$
  ASSERT (SELECT count(*) FROM public.editorial_activity_log) = 0, 'log leak';
$q$);

-- =====================================================================
-- AUTHOR
-- =====================================================================
SELECT pg_temp.chk('author', 'u_author', 'author creates own editorial draft', $q$
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, author_id)
  VALUES (@@a_new@@, 'en', 'Zsec new by A', 'zsec-new-a', '<p>x</p>', 'news', 'editorial', @@au_a@@);
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author cannot draft under another author [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, body_html, format, nature, author_id)
  VALUES ('en', 'Zsec spoof', 'zsec-spoof', '<p>x</p>', 'news', 'editorial', @@au_b@@);
$q$, 'row-level security');
SELECT pg_temp.chk('author', 'u_author', 'author cannot create partner content [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, body_html, format, nature, partner_type, author_id)
  VALUES ('en', 'Zsec partner by author', 'zsec-ap', '<p>x</p>', 'news', 'partner', 'sponsored_article', @@au_a@@);
$q$, 'row-level security');
SELECT pg_temp.chk('author', 'u_author', 'cross-author read and edit blocked', $q$
  ASSERT (SELECT count(*) FROM public.articles WHERE id = @@a_draft_b@@) = 0, 'read other';
  UPDATE public.articles SET title = 'hijacked' WHERE id = @@a_draft_b@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'edited other';
  DELETE FROM public.articles WHERE id = @@a_draft_b@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'deleted other';
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author cannot reassign own draft to another author [negative]', $q$
  UPDATE public.articles SET author_id = @@au_b@@ WHERE id = @@a_new@@;
$q$, 'row-level security');
SELECT pg_temp.chk('author', 'u_author', 'author moves own draft to in_review', $q$
  UPDATE public.articles SET state = 'in_review' WHERE id = @@a_new@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'moved';
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author cannot publish [negative]', $q$
  UPDATE public.articles SET state = 'published' WHERE id = @@a_new@@;
$q$, 'row-level security|cannot enter state');
SELECT pg_temp.chk('author', 'u_author', 'author cannot edit own published article (0 rows)', $q$
  UPDATE public.articles SET title = 'edited live' WHERE id = @@a_pub@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'edited';
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author sees only signals of assigned desk', $q$
  ASSERT (SELECT count(*) FROM public.watch_signals) = 1, 'count';
  ASSERT (SELECT id FROM public.watch_signals) = @@sig_latam@@, 'wrong signal';
  UPDATE public.watch_signals SET status = 'triaged'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'triaged';
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author has no monitoring registry or ranking access', $q$
  ASSERT (SELECT count(*) FROM public.watchlist_items) = 0, 'watchlist';
  ASSERT (SELECT count(*) FROM public.ranking_editions) = 0, 'rankings';
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author cannot change companies (0 rows)', $q$
  ASSERT (SELECT count(*) FROM public.companies) >= 2, 'read';
  UPDATE public.companies SET category = 'x'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'updated';
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author cannot self-verify a new source [negative]', $q$
  INSERT INTO public.sources (url, normalized_hostname, publication_name, source_type, tier, source_language, verification_status, verified_by, verified_at)
  VALUES ('https://selfverify-zsec.example/a', 'x', 'X', 'media', 'tier_c', 'en', 'verified', @@u_author@@, now());
$q$, 'row-level security');
SELECT pg_temp.chk('author', 'u_author', 'author adds unverified source and attaches it to own draft', $q$
  INSERT INTO public.sources (id, url, normalized_hostname, publication_name, source_title, source_type, tier, source_language)
  VALUES (@@s_auth@@, 'https://author-zsec.example/a', 'x', 'Author Source', 'Author lead', 'media', 'tier_c', 'en');
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (@@a_draft@@, @@s_auth@@, 'supporting');
$q$);
SELECT pg_temp.chk('author', 'u_author', 'author cannot attach to another author draft [negative]', $q$
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (@@a_draft_b@@, @@s_media@@, 'supporting');
$q$, 'row-level security');

-- =====================================================================
-- REVIEWER
-- =====================================================================
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer verifies a source', $q$
  UPDATE public.sources SET verification_status = 'verified', verified_by = @@u_reviewer@@, verified_at = now() WHERE id = @@s_unv@@;
  GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'verify';
$q$);
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer triages a signal', $q$
  UPDATE public.watch_signals SET status = 'triaged', triaged_by = @@u_reviewer@@, triaged_at = now() WHERE id = @@sig_dir@@;
  GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'triage';
$q$);
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer cannot publish or edit articles (0 rows)', $q$
  ASSERT (SELECT count(*) FROM public.articles WHERE id = @@a_new@@) = 1, 'read';
  UPDATE public.articles SET state = 'published' WHERE id = @@a_new@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'published';
$q$);
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer cannot publish rankings (0 rows)', $q$
  UPDATE public.ranking_editions SET state = 'archived'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'ranking';
$q$);
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer cannot make a company public (0 rows)', $q$
  UPDATE public.companies SET is_public = true WHERE id = @@c_priv@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'public';
$q$);
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'official-domain validation: unverified host rejected [negative]', $q$
  PERFORM public.review_confirm_official_source(@@c_priv@@, 'https://not-owned-zsec.example/about', 'X', 'en', ARRAY['legal_name']);
$q$, 'not a verified domain');
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'official-domain validation: verified domain confirms evidence', $q$
  ASSERT public.review_confirm_official_source(@@c_priv@@, 'https://zsec-priv.example/about', 'Zsec Private', 'en', ARRAY['legal_name']) IS NOT NULL, 'source';
  ASSERT (SELECT count(*) FROM public.company_fact_sources WHERE company_id = @@c_priv@@ AND field_key = 'legal_name') = 1, 'evidence';
$q$);
SELECT pg_temp.chk('reviewer', 'u_editor', 'editor cannot run the reviewer confirmation [negative]', $q$
  PERFORM public.review_confirm_official_source(@@c_priv@@, 'https://zsec-priv.example/team', 'X', 'en', ARRAY['legal_name']);
$q$, 'only an active reviewer');
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer cannot change fact-field rules', $q$
  UPDATE public.company_fact_fields SET required_for_publication = true WHERE key = 'category'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'rule';
$q$);
SELECT pg_temp.chk('reviewer', 'u_reviewer', 'reviewer cannot add fact fields [negative]', $q$
  INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, evidence_policy) VALUES ('zsec_x', 'X', 'X', 'text', 'official_company');
$q$, 'row-level security');

-- =====================================================================
-- EDITOR
-- =====================================================================
SELECT pg_temp.chk('editor', 'u_editor', 'editor cannot change required fact-field rules (0 rows)', $q$
  UPDATE public.company_fact_fields SET required_for_publication = true WHERE key = 'category'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'rule';
$q$);
SELECT pg_temp.chk('editor', 'u_editor', 'editor edits any draft, entities, monitoring and rankings', $q$
  UPDATE public.articles SET title = 'Zsec draft by B (edited)' WHERE id = @@a_draft_b@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'article';
  UPDATE public.companies SET category = 'wellness' WHERE id = @@c_priv@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'company';
  UPDATE public.watchlist_items SET notes = 'editor note' WHERE id = @@w1@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'watch';
  UPDATE public.ranking_methodologies SET description_en = 'Weighted sum.' WHERE id = @@meth@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'ranking';
$q$);
SELECT pg_temp.chk('editor', 'u_editor', 'editor publishes an article', $q$
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (@@a_draft_b@@, @@s_media@@, 'primary');
  UPDATE public.articles SET primary_source_id = @@s_media@@, featured_image_id = @@img_pub@@ WHERE id = @@a_draft_b@@;
  INSERT INTO public.article_topics (article_id, topic_id) VALUES (@@a_draft_b@@, @@t_pub@@);
  UPDATE public.articles SET state = 'in_review' WHERE id = @@a_draft_b@@;
  UPDATE public.articles SET state = 'published' WHERE id = @@a_draft_b@@;
  ASSERT (SELECT state = 'published' FROM public.articles WHERE id = @@a_draft_b@@), 'published';
$q$);

-- =====================================================================
-- TRANSLATOR
-- =====================================================================
SELECT pg_temp.chk('translator', 'u_translator', 'translator reads source article, sources and glossary', $q$
  ASSERT (SELECT count(*) FROM public.articles WHERE id = @@a_pub@@) = 1, 'article';
  ASSERT (SELECT count(*) FROM public.sources) > 0, 'sources';
  ASSERT (SELECT count(*) FROM public.glossary_terms WHERE id = @@g1@@) = 1, 'glossary';
$q$);
SELECT pg_temp.chk('translator', 'u_translator', 'translator has no draft, company, monitoring or ranking access', $q$
  ASSERT (SELECT count(*) FROM public.articles WHERE id = @@a_draft@@) = 0, 'draft';
  ASSERT (SELECT count(*) FROM public.companies) = 0, 'companies';
  ASSERT (SELECT count(*) FROM public.watch_signals) = 0, 'signals';
  ASSERT (SELECT count(*) FROM public.ranking_entries) = 0, 'rankings';
$q$);
SELECT pg_temp.chk('translator', 'u_translator', 'glossary is read-only for translator', $q$
  UPDATE public.glossary_terms SET term = 'x'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'updated';
$q$);
SELECT pg_temp.chk('translator', 'u_translator', 'translator cannot insert glossary terms [negative]', $q$
  INSERT INTO public.glossary_terms (term_language, term, slug, definition_html) VALUES ('es', 'x', 'zsec-x', '<p>x</p>');
$q$, 'row-level security');
SELECT pg_temp.chk('translator', 'u_translator', 'translator creates target draft and links translation', $q$
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, author_id)
  VALUES (@@a_es@@, 'es', 'Zsec abre un nuevo centro regional', 'zsec-pub-articulo', '<p>Cuerpo.</p>', 'news', 'editorial', @@au_a@@);
  INSERT INTO public.translations (source_article_id, target_article_id) VALUES (@@a_pub@@, @@a_es@@);
  ASSERT (SELECT count(*) FROM public.articles WHERE id = @@a_es@@) = 1, 'target draft readable';
$q$);
SELECT pg_temp.chk('translator', 'u_translator', 'translator cannot change nature [negative]', $q$
  UPDATE public.articles SET nature = 'partner', partner_type = 'sponsored_article' WHERE id = @@a_es@@;
$q$, 'row-level security');
SELECT pg_temp.chk('translator', 'u_translator', 'translator cannot publish [negative]', $q$
  UPDATE public.articles SET state = 'in_review' WHERE id = @@a_es@@;
$q$, 'row-level security');
SELECT pg_temp.chk('translator', 'u_translator', 'translator cannot edit the source article (0 rows)', $q$
  UPDATE public.articles SET title = 'x' WHERE id = @@a_pub@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'edited';
$q$);
SELECT pg_temp.chk('translator', 'u_translator', 'translator cannot create partner content [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, body_html, format, nature, partner_type, author_id)
  VALUES ('es', 'x', 'zsec-tp', '<p>x</p>', 'news', 'partner', 'sponsored_article', @@au_a@@);
$q$, 'row-level security');

-- =====================================================================
-- COMMERCIAL
-- =====================================================================
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial creates a partner draft', $q$
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, partner_type, author_id)
  VALUES (@@a_comm@@, 'en', 'Zsec partner draft', 'zsec-comm', '<p>x</p>', 'news', 'partner', 'sponsored_article', @@au_house@@);
$q$);
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial cannot create editorial content [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, body_html, format, nature, author_id)
  VALUES ('en', 'x', 'zsec-ce', '<p>x</p>', 'news', 'editorial', @@au_house@@);
$q$, 'row-level security');
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial isolation: no editorial, entity, source, monitoring or ranking rows', $q$
  ASSERT (SELECT count(*) FROM public.articles WHERE nature = 'editorial') = 0, 'editorial';
  ASSERT (SELECT count(*) FROM public.articles WHERE id = @@a_partner@@) = 0, 'others partner';
  ASSERT (SELECT count(*) FROM public.companies) = 0, 'companies';
  ASSERT (SELECT count(*) FROM public.people) = 0, 'people';
  ASSERT (SELECT count(*) FROM public.sources) = 0, 'sources';
  ASSERT (SELECT count(*) FROM public.company_domains) = 0, 'domains';
  ASSERT (SELECT count(*) FROM public.watchlist_items) + (SELECT count(*) FROM public.watch_signals) = 0, 'monitoring';
  ASSERT (SELECT count(*) FROM public.ranking_editions) + (SELECT count(*) FROM public.metric_snapshots) = 0, 'rankings';
  ASSERT (SELECT count(*) FROM public.internal_companies_needing_regularization) = 0, 'internal view';
$q$);
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial cannot verify sources (0 rows)', $q$
  UPDATE public.sources SET verification_status = 'rejected'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'verify';
$q$);
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial cannot confirm official sources [negative]', $q$
  PERFORM public.review_confirm_official_source(@@c_priv@@, 'https://zsec-priv.example/x', 'X', 'en', ARRAY['legal_name']);
$q$, 'only an active reviewer');
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial cannot attach sources or companies [negative]', $q$
  INSERT INTO public.article_companies (article_id, company_id) VALUES (@@a_comm@@, @@c_pub@@);
$q$, 'row-level security');
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial tags a topic and uploads media on own draft', $q$
  INSERT INTO public.article_topics (article_id, topic_id) VALUES (@@a_comm@@, @@t_pub@@);
  INSERT INTO public.media_assets (id, storage_path, rights_basis, mime_type) VALUES (@@img_comm@@, 'zsec/comm.jpg', 'client supplied', 'image/jpeg');
  ASSERT (SELECT count(*) FROM public.media_assets) = 1, 'only own media';
$q$);
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial moves partner draft to in_review', $q$
  UPDATE public.articles SET state = 'in_review' WHERE id = @@a_comm@@; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'moved';
$q$);
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial cannot publish [negative]', $q$
  UPDATE public.articles SET state = 'published' WHERE id = @@a_comm@@;
$q$, 'row-level security|cannot enter state');
SELECT pg_temp.chk('commercial', 'u_commercial', 'commercial cannot change nature [negative]', $q$
  UPDATE public.articles SET nature = 'editorial', partner_type = NULL WHERE id = @@a_comm@@;
$q$, 'row-level security');

-- =====================================================================
-- PUBLIC PEOPLE ELIGIBILITY AND COMPANY PERSISTENCE
-- =====================================================================
SELECT pg_temp.chk('eligibility', 'system', 'retire the supporting article', $q$
  UPDATE public.articles SET state = 'retired' WHERE id = @@a_pub@@;
$q$);
SELECT pg_temp.chk('eligibility', 'anon', 'person disappears after supporting article is retired', $q$
  ASSERT (SELECT count(*) FROM public.public_people WHERE slug = 'zsec-p1') = 0, 'still public';
  ASSERT (SELECT count(*) FROM public.people WHERE slug = 'zsec-p1') = 0, 'base still public';
  ASSERT (SELECT count(*) FROM public.public_editorial_articles WHERE slug = 'zsec-pub-article') = 0, 'retired article shown';
  ASSERT (SELECT count(*) FROM public.public_people WHERE slug = 'zsec-p2') = 1, 'ranking person lost';
$q$);
SELECT pg_temp.chk('eligibility', 'system', 'archive the supporting ranking', $q$
  UPDATE public.ranking_editions SET state = 'archived' WHERE id = @@ed@@;
$q$);
SELECT pg_temp.chk('eligibility', 'anon', 'person disappears after supporting ranking is archived', $q$
  ASSERT (SELECT count(*) FROM public.public_people WHERE slug = 'zsec-p2') = 0, 'still public';
  ASSERT (SELECT count(*) FROM public.public_rankings WHERE slug = 'zsec-leaders-2026') = 0, 'archived ranking shown';
  ASSERT (SELECT count(*) FROM public.public_ranking_entry_metrics WHERE edition_slug = 'zsec-leaders-2026') = 0, 'breakdown shown';
$q$);
SELECT pg_temp.chk('persistence', 'u_admin', 'admin tightens the catalogue (category required)', $q$
  UPDATE public.company_fact_fields SET required_for_publication = true WHERE key = 'category'; GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 1, 'rule';
$q$);
SELECT pg_temp.chk('persistence', 'anon', 'public company page persists after tightening', $q$
  ASSERT (SELECT count(*) FROM public.public_companies WHERE slug = 'zsec-pub') = 1, 'company vanished';
  ASSERT (SELECT category IS NULL FROM public.public_companies WHERE slug = 'zsec-pub'), 'unevidenced category shown';
$q$);
SELECT pg_temp.chk('persistence', 'u_editor', 'internal view lists the company for regularization', $q$
  ASSERT (SELECT 'category' = ANY (missing_required_facts) FROM public.internal_companies_needing_regularization WHERE slug = 'zsec-pub'), 'not listed';
$q$);
SELECT pg_temp.chk('persistence', 'u_editor', 'tightened rules govern future publication [negative]', $q$
  UPDATE public.companies SET is_public = true WHERE id = @@c_priv@@;
$q$, 'category');

-- =====================================================================
-- REPORT
-- =====================================================================
SELECT (SELECT count(*) FILTER (WHERE ok) FROM t_results) AS passed,
       (SELECT count(*) FILTER (WHERE NOT ok) FROM t_results) AS failed,
       n, area, who, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result,
       CASE WHEN ok THEN '' ELSE left(detail, 220) END AS detail
FROM t_results ORDER BY n;
ROLLBACK;
