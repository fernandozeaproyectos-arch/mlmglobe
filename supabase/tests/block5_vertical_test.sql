-- =====================================================================
-- Block 5 vertical validation against imported data (Phases 1-6).
-- Run as a privileged database role (e.g. postgres) with psql -f or the SQL runner.
-- Everything runs inside one transaction and is ROLLED BACK: no residue.
-- Each case runs in its own sub-transaction; deferred constraints are forced
-- to fire at the end of each case (SET CONSTRAINTS ALL IMMEDIATE).
-- Negative cases pass only when the expected error message matches.
-- =====================================================================
BEGIN;
SET LOCAL client_min_messages = warning;

CREATE TEMP TABLE t_ids (key text PRIMARY KEY, v uuid NOT NULL);
CREATE TEMP TABLE t_results (n serial, area text, name text, ok boolean, detail text);

CREATE FUNCTION pg_temp.id(k text) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE r uuid;
BEGIN
  SELECT v INTO r FROM t_ids WHERE key = k;
  IF r IS NULL THEN r := gen_random_uuid(); INSERT INTO t_ids VALUES (k, r); END IF;
  RETURN r;
END $f$;

CREATE FUNCTION pg_temp.as_user(k text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.id(k)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(k), 'role', 'authenticated')::text, true);
END $f$;

CREATE FUNCTION pg_temp.as_system() RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
END $f$;

CREATE FUNCTION pg_temp.assert(c boolean, msg text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  IF NOT coalesce(c, false) THEN RAISE EXCEPTION 'ASSERT FAILED: %', msg; END IF;
END $f$;

CREATE FUNCTION pg_temp.chk(p_area text, p_name text, p_body text, p_expect text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $f$
DECLARE err text;
BEGIN
  BEGIN
    PERFORM pg_temp.as_system();
    SET CONSTRAINTS ALL DEFERRED;
    EXECUTE 'DO $body$ BEGIN ' || p_body || ' END $body$';
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    IF p_expect IS NOT NULL THEN RAISE EXCEPTION '__expected_error_not_raised__'; END IF;
  EXCEPTION WHEN OTHERS THEN
    err := SQLERRM;
  END;
  PERFORM pg_temp.as_system();
  INSERT INTO t_results (area, name, ok, detail) VALUES (p_area, p_name,
    CASE WHEN p_expect IS NULL THEN err IS NULL
         ELSE err IS NOT NULL AND err <> '__expected_error_not_raised__' AND err !~* 'malformed array literal' AND err ~* p_expect END,
    coalesce(err, 'ok'));
END $f$;

-- ---------- fixture helpers ----------
CREATE FUNCTION pg_temp.cty(iso text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM public.countries WHERE iso_code = iso $f$;

CREATE FUNCTION pg_temp.company(k text, legal text, parent text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.companies (id, legal_name, slug, origin_country_id, parent_company_id)
  VALUES (pg_temp.id(k), legal, 'zzt-' || replace(k, '_', '-'), pg_temp.cty('US'),
          CASE WHEN parent IS NULL THEN NULL ELSE pg_temp.id(parent) END);
END $f$;

CREATE FUNCTION pg_temp.src(k text, typ public.source_type, tr public.source_tier, pub text,
  title text DEFAULT NULL, company text DEFAULT NULL, verified boolean DEFAULT true, u text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.sources (id, company_id, url, normalized_hostname, publication_name, source_title, source_type, tier,
    source_language, verification_status, verified_by, verified_at)
  VALUES (pg_temp.id(k), CASE WHEN company IS NULL THEN NULL ELSE pg_temp.id(company) END,
    coalesce(u, 'https://' || replace(k, '_', '-') || '.src-test.example/doc'), 'placeholder.example', pub, title, typ, tr, 'en',
    CASE WHEN verified THEN 'verified' ELSE 'unverified' END::public.source_verification_status,
    CASE WHEN verified THEN pg_temp.id('u_reviewer') END, CASE WHEN verified THEN now() END);
END $f$;

CREATE FUNCTION pg_temp.article(k text, title text, fmt public.article_format DEFAULT 'news',
  nat public.article_nature DEFAULT 'editorial', pt public.partner_type DEFAULT NULL,
  lang public.article_language DEFAULT 'en') RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, partner_type, author_id)
  VALUES (pg_temp.id(k), lang, title, 'zzt-' || replace(k, '_', '-'), '<p>Reported body text.</p>', fmt, nat, pt, pg_temp.id('auth1'));
END $f$;

CREATE FUNCTION pg_temp.attach(ka text, ks text, r public.source_role) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (pg_temp.id(ka), pg_temp.id(ks), r);
  IF r = 'primary' THEN UPDATE public.articles SET primary_source_id = pg_temp.id(ks) WHERE id = pg_temp.id(ka); END IF;
END $f$;

CREATE FUNCTION pg_temp.topic(ka text, kt text) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.article_topics (article_id, topic_id) VALUES (pg_temp.id(ka), pg_temp.id(kt))
$f$;

-- 0023: an enhanced article leaving pending verification for review gets the editor's explicit
-- VERIFICATION COMPLETED sign-off (passing through the stage alone no longer counts).
CREATE FUNCTION pg_temp.state(ka text, s public.article_state) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE c text := current_setting('request.jwt.claims', true); sub text := current_setting('request.jwt.claim.sub', true);
BEGIN
  IF s = 'in_review' AND EXISTS (SELECT 1 FROM public.articles WHERE id = pg_temp.id(ka) AND state = 'pending_verification' AND editorial_risk = 'enhanced') THEN
    PERFORM pg_temp.as_user('u_editor');
    PERFORM public.complete_article_verification(pg_temp.id(ka), 'Test sign-off: facts checked against the attached sources.');
    PERFORM set_config('request.jwt.claims', coalesce(c, ''), true); PERFORM set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
  END IF;
  UPDATE public.articles SET state = s WHERE id = pg_temp.id(ka);
END $f$;

CREATE FUNCTION pg_temp.watch(k text, kind public.watch_kind, typ public.source_type, tr public.source_tier, u text,
  company text DEFAULT NULL, active boolean DEFAULT true, competitor boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.watchlist_items (id, source_key, label, kind, source_type_on_conversion, url, normalized_url,
    normalized_hostname, tier, company_id, source_language, cadence, desk, status, verification_status, verified_by,
    verified_at, is_competitor)
  VALUES (pg_temp.id(k), replace(k, '_', '-'), initcap(replace(k, '_', ' ')), kind, typ, u, 'x', 'placeholder.example', tr,
    CASE WHEN company IS NULL THEN NULL ELSE pg_temp.id(company) END, 'en', 'daily', 'global_monitoring',
    CASE WHEN active THEN 'active' ELSE 'paused' END::public.watch_status,
    CASE WHEN active THEN 'verified' ELSE 'unverified' END::public.source_verification_status,
    CASE WHEN active THEN pg_temp.id('u_reviewer') END, CASE WHEN active THEN now() END, competitor);
END $f$;

CREATE FUNCTION pg_temp.signal(ks text, kw text, headline text, u text, legal boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.watch_checks (id, watchlist_item_id, result) VALUES (pg_temp.id(ks || '_check'), pg_temp.id(kw), 'findings');
  INSERT INTO public.watch_signals (id, watch_check_id, watchlist_item_id, headline, url, requires_legal_review)
  VALUES (pg_temp.id(ks), pg_temp.id(ks || '_check'), pg_temp.id(kw), headline, u, legal);
END $f$;

-- =====================================================================
-- FIXTURES

-- Temporary actors (literal ids so role-switched bodies need no pg_temp calls).
INSERT INTO t_ids VALUES ('u_com', '00000000-0000-4000-8000-0000000000c1'), ('u_plain', '00000000-0000-4000-8000-0000000000c2'),
  ('a_rt', '00000000-0000-4000-8000-0000000000a1');
CREATE FUNCTION pg_temp.co(slug text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM public.companies WHERE companies.slug = co.slug $f$;

-- =====================================================================
-- PHASE 1: IMPORTED DATA (read-only assertions on real rows)
-- =====================================================================
SELECT pg_temp.chk('P1 imports', '31 companies, 35 domains, 68 watchlist items', $q$
  PERFORM pg_temp.assert((SELECT count(*) FROM public.companies) = 31, 'companies');
  PERFORM pg_temp.assert((SELECT count(*) FROM public.company_domains) = 35, 'domains');
  PERFORM pg_temp.assert((SELECT count(*) FROM public.watchlist_items) = 68, 'watchlist');
$q$);
SELECT pg_temp.chk('P1 imports', 'no imported company is public', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.companies WHERE is_public), 'public');
$q$);
SELECT pg_temp.chk('P1 imports', 'domains unverified except uvaco.com (legacy, rejected)', $q$
  PERFORM pg_temp.assert((SELECT count(*) FROM public.company_domains WHERE status <> 'unverified') = 1, 'one non-unverified');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.company_domains d JOIN public.companies c ON c.id = d.company_id
    WHERE c.slug = 'uvaco' AND d.normalized_domain = 'uvaco.com' AND d.domain_type = 'legacy' AND d.status = 'rejected'), 'uvaco');
$q$);
SELECT pg_temp.chk('P1 imports', 'every unverified watchlist item is paused', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.watchlist_items WHERE verification_status <> 'verified' AND status <> 'paused'), 'paused');
$q$);
SELECT pg_temp.chk('P1 imports', 'no duplicate slug, domain, source_key or normalized_url', $q$
  PERFORM pg_temp.assert((SELECT count(*) = count(DISTINCT slug) FROM public.companies), 'slug');
  PERFORM pg_temp.assert((SELECT count(*) = count(DISTINCT normalized_domain) FROM public.company_domains), 'domain');
  PERFORM pg_temp.assert((SELECT count(*) = count(DISTINCT source_key) AND count(*) = count(DISTINCT normalized_url) FROM public.watchlist_items), 'watch');
$q$);
SELECT pg_temp.chk('P1 imports', 'company and country references resolved', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.companies WHERE origin_country_id IS NULL), 'origin country');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.company_domains WHERE company_id IS NULL), 'domain company');
$q$);
SELECT pg_temp.chk('P1 imports', 'empty founded_year stays empty (31/31)', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.companies WHERE founded_year IS NOT NULL), 'no invented years');
$q$);
SELECT pg_temp.chk('P1 imports', 'SEC EDGAR: regulator / securities_filing / no company / US / paused / unverified', $q$
  PERFORM pg_temp.assert((SELECT kind = 'regulator' AND source_type_on_conversion = 'securities_filing' AND company_id IS NULL
    AND country_id = pg_temp.cty('US') AND status = 'paused' AND verification_status = 'unverified'
    FROM public.watchlist_items WHERE source_key = 'us-sec-edgar'), 'edgar');
$q$);
SELECT pg_temp.chk('P1 imports', 'rejected domain uvaco.com cannot validate an official source [negative]', $q$
  INSERT INTO public.sources (company_id, url, normalized_hostname, publication_name, source_type, tier, source_language)
  VALUES (pg_temp.co('uvaco'), 'https://uvaco.com/about', 'x', 'UVACO', 'official_site', 'tier_b', 'en');
$q$, 'domain|official|hostname');

-- =====================================================================
-- FIXTURES (temporary, rolled back)
-- =====================================================================
SELECT pg_temp.chk('fixtures', 'temporary users, profiles, media, settings, topic, author, people, sources', $q$
  INSERT INTO auth.users (id, instance_id, aud, role, email)
  SELECT pg_temp.id(k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@block5.test.invalid'
  FROM unnest(ARRAY['u_admin','u_reviewer','u_editor','u_author','u_com','u_plain']) k;
  INSERT INTO public.profiles (id, full_name, role, active) VALUES
    (pg_temp.id('u_admin'), 'Admin', 'admin', true), (pg_temp.id('u_reviewer'), 'Reviewer', 'reviewer', true),
    (pg_temp.id('u_editor'), 'Editor', 'editor', true), (pg_temp.id('u_author'), 'Author', 'author', true),
    (pg_temp.id('u_com'), 'Commercial', 'commercial', true), (pg_temp.id('u_plain'), 'Pending', NULL, false);
  INSERT INTO public.media_assets (id, storage_path, rights_basis, alt_en, alt_es, mime_type) VALUES
    (pg_temp.id('img_fb'), 'zzt/fallback.jpg', 'owned', 'MLM Globe newsroom illustration', 'Ilustración de la redacción', 'image/jpeg');
  -- 0023: fixture images carry confirmed rights and a recorded source
  UPDATE public.media_assets SET rights_status = 'owned', image_source = 'MLM Globe test fixture' WHERE created_at >= now();
  INSERT INTO public.editorial_settings (default_article_image_id, fallback_alt_en, fallback_alt_es)
  VALUES (pg_temp.id('img_fb'), 'MLM Globe newsroom illustration', 'Ilustración de la redacción de MLM Globe');
  INSERT INTO public.topics (id, name_en, name_es, slug_en, slug_es, active, is_public) VALUES
    (pg_temp.id('topic_global'), 'Industry', 'Industria', 'zzt-industry', 'zzt-industria', true, true);
  INSERT INTO public.authors (id, profile_id, display_name, slug) VALUES (pg_temp.id('auth1'), pg_temp.id('u_author'), 'Test Author', 'zzt-author');
  INSERT INTO public.people (id, full_name, slug, person_type) VALUES
    (pg_temp.id('p_dist'), 'Test Distributor', 'zzt-dist', 'distributor'), (pg_temp.id('p_ctx'), 'Context Person', 'zzt-ctx', 'specialist');
  PERFORM pg_temp.src('s_trade', 'media', 'tier_d', 'Trade Weekly', 'Herbalife expands into Peru with new hub');
  PERFORM pg_temp.src('s_e', 'social_account', 'tier_e', 'Anonymous forum', 'Rumour thread');
  PERFORM pg_temp.src('s_reg', 'regulator', 'tier_a', 'Consumer Protection Authority');
  PERFORM pg_temp.src('s_rel1', 'company_statement', 'tier_b', 'Herbalife spokesperson', NULL, NULL, true, 'https://rel1.src-test.example/doc');
  PERFORM pg_temp.src('s_rel2', 'company_statement', 'tier_b', 'Herbalife spokesperson', NULL, NULL, true, 'https://rel2.src-test.example/doc');
  UPDATE public.sources SET company_id = pg_temp.co('herbalife') WHERE id IN (pg_temp.id('s_rel1'), pg_temp.id('s_rel2'));
$q$);

-- =====================================================================
-- PHASE 2: ROLE ISOLATION (as the real authenticated role)
-- =====================================================================
SELECT pg_temp.chk('P2 security', 'commercial cannot read monitoring [negative]', $q$
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000c1', true);
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF (SELECT count(*) FROM public.watchlist_items) = 0 AND (SELECT count(*) FROM public.watch_signals) = 0 THEN RAISE EXCEPTION 'no rows visible'; END IF;
$q$, 'permission denied|no rows visible');
SELECT pg_temp.chk('P2 security', 'commercial cannot create or modify rankings [negative]', $q$
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000c1', true);
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO public.ranking_methodologies (slug, version, name_en, name_es, description_en, description_es) VALUES ('zzt-c', '1', 'x', 'x', 'x', 'x');
$q$, 'permission denied|row-level security');
SELECT pg_temp.chk('P2 security', 'inactive role-less profile sees no internal data [negative]', $q$
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000c2', true);
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c2","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF (SELECT count(*) FROM public.companies) = 0 AND (SELECT count(*) FROM public.company_domains) = 0 THEN RAISE EXCEPTION 'no rows visible'; END IF;
$q$, 'permission denied|no rows visible');
SELECT pg_temp.chk('P2 security', 'anonymous cannot read base tables [negative]', $q$
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  -- RLS: anon sees no non-public company rows through the base table
  IF (SELECT count(*) FROM public.companies) <> 0 THEN RAISE EXCEPTION 'anon saw rows'; END IF;
  -- column privileges: private columns stay unreadable
  PERFORM internal_notes FROM public.companies;
$q$, 'permission denied');
SELECT pg_temp.chk('P2 security', 'no public view exposes internal columns', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'public\_%'
    AND column_name ~ '(response_required|response_status|response_text|internal|notes|verified_by|verified_at|editorial_risk|risk_reason|snapshot|created_by|updated_by|profile_id|requested_at|received_at)'), 'leak');
$q$);

-- =====================================================================
-- PHASE 3: CORPORATE EVIDENCE (real company herbalife, rolled back)
-- =====================================================================
SELECT pg_temp.chk('P3 evidence', 'verifying the corporate hostname creates no fact evidence', $q$
  UPDATE public.company_domains SET status = 'verified', verified_by = pg_temp.id('u_reviewer'), verified_at = now(), evidence_url = 'https://www.herbalife.com/'
  WHERE normalized_domain = 'herbalife.com';
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.company_fact_sources WHERE company_id = pg_temp.co('herbalife')), 'no evidence');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.sources WHERE company_id = pg_temp.co('herbalife') AND source_type = 'official_site'), 'no source');
$q$);
SELECT pg_temp.chk('P3 evidence', 'imported values without evidence are not public', $q$
  PERFORM pg_temp.assert(public.company_fact_raw_value(pg_temp.co('herbalife'), 'category') = '"nutrition"'::jsonb, 'raw');
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.co('herbalife'), 'category') IS NULL, 'category hidden');
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.co('herbalife'), 'legal_name') IS NULL, 'legal hidden');
$q$);
SELECT pg_temp.chk('P3 evidence', 'incompatible policy in batch rejected with precise message [negative]', $q$
  INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, storage, evidence_policy, display_order)
  VALUES ('zz_reg_no', 'Registry no.', 'N.º registro', 'text', 'dynamic', 'authoritative_external', 99);
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM public.review_confirm_official_source(pg_temp.co('herbalife'), 'https://www.herbalife.com/about-us', 'Herbalife', 'en', ARRAY['legal_name','zz_reg_no']);
$q$, 'does not satisfy evidence policy');
SELECT pg_temp.chk('P3 evidence', 'multi-field batch creates one verified official_site and links only selected fields', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  INSERT INTO t_ids VALUES ('s_off', public.review_confirm_official_source(pg_temp.co('herbalife'),
    'https://www.herbalife.com/about-us', 'Herbalife', 'en', ARRAY['legal_name','trade_name']));
  PERFORM pg_temp.assert((SELECT source_type = 'official_site' AND verification_status = 'verified' FROM public.sources WHERE id = pg_temp.id('s_off')), 'official');
  PERFORM pg_temp.assert((SELECT count(*) = 2 FROM public.company_fact_sources WHERE source_id = pg_temp.id('s_off')), 'two links');
  PERFORM pg_temp.assert(NOT public.company_fact_has_evidence(pg_temp.co('herbalife'), 'category'), 'category untouched');
  PERFORM pg_temp.assert(NOT public.company_fact_has_evidence(pg_temp.co('herbalife'), 'status'), 'status untouched');
$q$);
SELECT pg_temp.chk('P3 evidence', 'repeat with the same URL reuses the source and creates no duplicate links', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM pg_temp.assert(public.review_confirm_official_source(pg_temp.co('herbalife'),
    'https://www.herbalife.com/about-us?utm_source=x', 'Herbalife', 'en', ARRAY['legal_name','trade_name']) = pg_temp.id('s_off'), 'same id');
  PERFORM pg_temp.assert((SELECT count(*) = 1 FROM public.sources WHERE company_id = pg_temp.co('herbalife') AND source_type = 'official_site'), 'one source');
  PERFORM pg_temp.assert((SELECT count(*) = 2 FROM public.company_fact_sources WHERE source_id = pg_temp.id('s_off')), 'still two');
$q$);
SELECT pg_temp.chk('P3 evidence', 'public output shows only evidenced facts', $q$
  UPDATE public.companies SET is_public = true WHERE id = pg_temp.co('herbalife');
  PERFORM pg_temp.assert((SELECT legal_name = 'Herbalife' AND trade_name = 'Herbalife' AND category IS NULL AND founded_year IS NULL
    FROM public.public_companies WHERE slug = 'herbalife'), 'filtered');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.public_companies WHERE slug <> 'herbalife'), 'others private');
$q$);
SELECT pg_temp.chk('P6 visibility', 'tightening fact fields keeps company public and flags regularization', $q$
  UPDATE public.company_fact_fields SET required_for_publication = true WHERE key = 'category';
  PERFORM pg_temp.assert((SELECT is_public FROM public.companies WHERE slug = 'herbalife'), 'still public');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.internal_companies_needing_regularization WHERE slug = 'herbalife'), 'regularization');
  UPDATE public.company_fact_fields SET required_for_publication = false WHERE key = 'category';
$q$);

-- =====================================================================
-- PHASE 4: EDITORIAL WORKFLOW AND RIGHT OF REPLY
-- =====================================================================
SELECT pg_temp.chk('P4 editorial', 'routine note publishes on one verified tier_d primary; citation is public', $q$
  PERFORM pg_temp.article('a_rt', 'Herbalife opens Lima distribution hub');
  PERFORM pg_temp.attach('a_rt', 's_trade', 'primary');
  PERFORM pg_temp.topic('a_rt', 'topic_global');
  PERFORM pg_temp.state('a_rt', 'in_review');
  PERFORM pg_temp.state('a_rt', 'published');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.public_article_sources WHERE article_slug = 'zzt-a-rt' AND publication_name = 'Trade Weekly' AND is_primary), 'citation');
$q$);
SELECT pg_temp.chk('P2 security', 'commercial cannot publish or edit an article [negative]', $q$
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000c1', true);
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE public.articles SET title = 'Commercial edit' WHERE id = '00000000-0000-4000-8000-0000000000a1';
  IF NOT FOUND THEN RAISE EXCEPTION 'no rows updated'; END IF;
$q$, 'permission denied|row-level|no rows updated');
SELECT pg_temp.chk('P4 editorial', 'headline identical to normalized source_title rejected [negative]', $q$
  PERFORM pg_temp.article('a_copy', 'HERBALIFE expands into Peru with new hub!');
  PERFORM pg_temp.attach('a_copy', 's_trade', 'primary');
  PERFORM pg_temp.topic('a_copy', 'topic_global');
  PERFORM pg_temp.state('a_copy', 'in_review');
  PERFORM pg_temp.state('a_copy', 'published');
$q$, 'headline');
SELECT pg_temp.chk('P4 editorial', 'tier_e source can never be attached [negative]', $q$
  PERFORM pg_temp.article('a_e', 'Tier E attach test');
  PERFORM pg_temp.attach('a_e', 's_e', 'supporting');
$q$, 'tier_e');
SELECT pg_temp.chk('P4 editorial', 'analysis requires its own image with alt text [negative]', $q$
  PERFORM pg_temp.article('a_an', 'What Peru growth means for Herbalife', 'analysis');
  PERFORM pg_temp.attach('a_an', 's_trade', 'primary');
  PERFORM pg_temp.topic('a_an', 'topic_global');
  PERFORM pg_temp.state('a_an', 'in_review');
  PERFORM pg_temp.state('a_an', 'published');
$q$, 'image');
SELECT pg_temp.chk('P4 editorial', 'two releases from the same company are not independent', $q$
  PERFORM pg_temp.assert(NOT public.sources_independent(pg_temp.id('s_rel1'), pg_temp.id('s_rel2')), 'dependent');
$q$);
SELECT pg_temp.chk('P4 editorial', 'enhanced note rejects tier_d primary [negative]', $q$
  PERFORM pg_temp.article('a_ed', 'Distributors allege unpaid bonuses at Herbalife');
  UPDATE public.articles SET editorial_risk = 'enhanced', risk_reason = 'Material allegations' WHERE id = pg_temp.id('a_ed');
  PERFORM pg_temp.attach('a_ed', 's_trade', 'primary');
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_ed'), pg_temp.co('herbalife'), true);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_ed'), pg_temp.co('herbalife'), 'requested', now() - interval '49 hours');
  UPDATE public.article_responses SET response_status = 'no_response' WHERE article_id = pg_temp.id('a_ed') AND company_id = pg_temp.co('herbalife');
  PERFORM pg_temp.state('a_ed', 'pending_verification');
  PERFORM pg_temp.state('a_ed', 'in_review');
  PERFORM pg_temp.state('a_ed', 'published');
$q$, 'tier_d|tier_a_or_b|enhanced');
SELECT pg_temp.chk('P4 reply', 'regulator source forces enhanced risk (setup)', $q$
  PERFORM pg_temp.article('a_enh', 'Regulator opens inquiry into Herbalife marketing');
  PERFORM pg_temp.attach('a_enh', 's_reg', 'primary');
  PERFORM pg_temp.attach('a_enh', 's_trade', 'attribution');
  PERFORM pg_temp.assert((SELECT editorial_risk = 'enhanced' FROM public.articles WHERE id = pg_temp.id('a_enh')), 'forced');
  PERFORM pg_temp.state('a_enh', 'pending_verification');
  PERFORM pg_temp.state('a_enh', 'in_review');
$q$);
SELECT pg_temp.chk('P4 reply', '1. enhanced without a response_required subject rejected [negative]', $q$
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_enh'), pg_temp.co('herbalife'), false);
  PERFORM pg_temp.state('a_enh', 'published');
$q$, 'enhanced_requires_response_subject');
SELECT pg_temp.chk('P4 reply', '2-3. company + distributor marked, only company responded: rejected [negative]', $q$
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_enh'), pg_temp.co('herbalife'), true);
  INSERT INTO public.article_people (article_id, person_id, response_required) VALUES (pg_temp.id('a_enh'), pg_temp.id('p_dist'), true);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.co('herbalife'), 'requested', now());
  PERFORM pg_temp.state('a_enh', 'published');
$q$, 'missing_response_record');
SELECT pg_temp.chk('P4 reply', '4-6. distributor response + contextual person (not required): publishes on fallback image', $q$
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_enh'), pg_temp.co('herbalife'), true);
  INSERT INTO public.article_people (article_id, person_id, response_required) VALUES
    (pg_temp.id('a_enh'), pg_temp.id('p_dist'), true), (pg_temp.id('a_enh'), pg_temp.id('p_ctx'), false);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.co('herbalife'), 'requested', now());
  INSERT INTO public.article_responses (article_id, person_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.id('p_dist'), 'requested', now() - interval '49 hours');
  UPDATE public.article_responses SET response_status = 'no_response' WHERE article_id = pg_temp.id('a_enh') AND person_id = pg_temp.id('p_dist');
  UPDATE public.article_responses SET response_status = 'declined' WHERE article_id = pg_temp.id('a_enh') AND company_id = pg_temp.co('herbalife');
  PERFORM pg_temp.state('a_enh', 'published');
  PERFORM pg_temp.assert((SELECT state = 'published' AND featured_image_id IS NULL FROM public.articles WHERE id = pg_temp.id('a_enh')), 'published');
$q$);
SELECT pg_temp.chk('P4 reply', '7. response for an unlinked subject rejected [negative]', $q$
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.co('uvaco'), 'requested', now());
$q$, 'attached|foreign key');
SELECT pg_temp.chk('P4 reply', '8a. marked subject cannot be removed [negative]', $q$
  DELETE FROM public.article_responses WHERE article_id = pg_temp.id('a_enh') AND person_id = pg_temp.id('p_dist');
  DELETE FROM public.article_people WHERE article_id = pg_temp.id('a_enh') AND person_id = pg_temp.id('p_dist');
$q$, 'response_required');
SELECT pg_temp.chk('P4 reply', '8b. subject with a recorded response cannot be removed [negative]', $q$
  UPDATE public.article_people SET response_required = false WHERE article_id = pg_temp.id('a_enh') AND person_id = pg_temp.id('p_dist');
  DELETE FROM public.article_people WHERE article_id = pg_temp.id('a_enh') AND person_id = pg_temp.id('p_dist');
$q$, 'foreign key|response');
SELECT pg_temp.chk('P4 reply', '9. exactly one response per subject and article [negative]', $q$
  INSERT INTO public.article_responses (article_id, person_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.id('p_dist'), 'requested', now());
$q$, 'uniq|duplicate');
SELECT pg_temp.chk('P4 reply', '10. public views do not expose reply workflow', $q$
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.public_article_companies), 'subject visible');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('public_article_companies','public_article_people')
    AND column_name ~ 'response'), 'no response columns');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'public%response%'), 'no response view');
$q$);

-- =====================================================================
-- PHASE 5: MONITORING (temporary items only; no external requests)
-- =====================================================================
SELECT pg_temp.chk('P5 monitoring', 'setup: temporary verified items (tier_c, competitor tier_d, tier_e)', $q$
  PERFORM pg_temp.watch('w_c', 'media_outlet', 'media', 'tier_c', 'https://daily-test.example/', NULL, true);
  PERFORM pg_temp.watch('w_d', 'media_outlet', 'media', 'tier_d', 'https://rival-test.example/', NULL, true, true);
  INSERT INTO t_ids SELECT 'herb', id FROM public.companies WHERE slug = 'herbalife' ON CONFLICT DO NOTHING;
  PERFORM pg_temp.watch('w_e', 'social_account', 'social_account', 'tier_e', 'https://social-test.example/herbalife', 'herb', true);
$q$);
SELECT pg_temp.chk('P5 monitoring', 'no_findings keeps actor, date and result; no signals', $q$
  INSERT INTO public.watch_checks (id, watchlist_item_id, result, checked_by) VALUES (pg_temp.id('wc_nf'), pg_temp.id('w_c'), 'no_findings', pg_temp.id('u_editor'));
  PERFORM pg_temp.assert((SELECT checked_by = pg_temp.id('u_editor') AND checked_at IS NOT NULL AND result = 'no_findings' FROM public.watch_checks WHERE id = pg_temp.id('wc_nf')), 'kept');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.watch_signals WHERE watch_check_id = pg_temp.id('wc_nf')), 'no signals');
$q$);
SELECT pg_temp.chk('P5 monitoring', 'findings without a signal rejected [negative]', $q$
  INSERT INTO public.watch_checks (watchlist_item_id, result) VALUES (pg_temp.id('w_c'), 'findings');
$q$, 'signal');
SELECT pg_temp.chk('P5 monitoring', 'error check keeps error_message', $q$
  INSERT INTO public.watch_checks (id, watchlist_item_id, result, error_message) VALUES (pg_temp.id('wc_err'), pg_temp.id('w_c'), 'error', 'Timeout at 30s');
  PERFORM pg_temp.assert((SELECT error_message = 'Timeout at 30s' FROM public.watch_checks WHERE id = pg_temp.id('wc_err')), 'kept');
$q$);
SELECT pg_temp.chk('P5 monitoring', 'tier_c signal converts as primary; traceable to its check', $q$
  PERFORM pg_temp.signal('sig_c', 'w_c', 'Daily: Herbalife enters Bolivia', 'https://daily-test.example/herbalife-bolivia');
  PERFORM pg_temp.article('a_c', 'Herbalife launches in Bolivia');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_c'), pg_temp.id('a_c'));
  PERFORM pg_temp.as_system();
  PERFORM pg_temp.assert((SELECT role = 'primary' FROM public.article_sources WHERE article_id = pg_temp.id('a_c')), 'primary');
  PERFORM pg_temp.assert((SELECT status = 'converted' AND watch_check_id = pg_temp.id('sig_c_check') AND watchlist_item_id = pg_temp.id('w_c')
    FROM public.watch_signals WHERE id = pg_temp.id('sig_c')), 'traceable');
$q$);
SELECT pg_temp.chk('P5 monitoring', 'signal converts only once [negative]', $q$
  PERFORM pg_temp.article('a_c2', 'Herbalife Bolivia second take');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_c'), pg_temp.id('a_c2'));
$q$, 'already converted');
SELECT pg_temp.chk('P5 monitoring', 'competitor tier_d converts into routine note with public citation and original headline', $q$
  PERFORM pg_temp.signal('sig_d', 'w_d', 'Rival Weekly: Herbalife lands in Peru', 'https://rival-test.example/herbalife-peru');
  PERFORM pg_temp.article('a_d', 'Herbalife begins operations in Peru');
  PERFORM pg_temp.topic('a_d', 'topic_global');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_d'), pg_temp.id('a_d'));
  PERFORM pg_temp.as_system();
  PERFORM pg_temp.state('a_d', 'in_review');
  PERFORM pg_temp.state('a_d', 'published');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.public_article_sources WHERE article_slug = 'zzt-a-d' AND source_title = 'Rival Weekly: Herbalife lands in Peru'), 'citation');
$q$);
SELECT pg_temp.chk('P5 monitoring', 'tier_d signal cannot become primary of an enhanced note [negative]', $q$
  PERFORM pg_temp.signal('sig_d2', 'w_d', 'Rival: complaints mount at Herbalife', 'https://rival-test.example/herbalife-complaints');
  PERFORM pg_temp.article('a_d2', 'Distributors file complaints over Herbalife bonuses');
  UPDATE public.articles SET editorial_risk = 'enhanced' WHERE id = pg_temp.id('a_d2');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_d2'), pg_temp.id('a_d2'), 'primary');
$q$, 'only as attribution or supporting');
SELECT pg_temp.chk('P5 monitoring', 'tier_e signal stays a lead (no source, no attachment)', $q$
  PERFORM pg_temp.signal('sig_e', 'w_e', 'Anonymous post claims Herbalife layoffs', 'https://social-test.example/herbalife/post/1');
  PERFORM pg_temp.article('a_le', 'Herbalife reorganises regional team');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM pg_temp.assert(public.convert_signal_to_article(pg_temp.id('sig_e'), pg_temp.id('a_le')) IS NULL, 'no source');
  PERFORM pg_temp.as_system();
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.article_sources WHERE article_id = pg_temp.id('a_le')), 'no attachment');
$q$);

-- =====================================================================
-- PHASE 6: RANKINGS, PEOPLE, VISIBILITY
-- =====================================================================
SELECT pg_temp.chk('P6 people', 'distributor without published content has no effective visibility [negative]', $q$
  INSERT INTO public.people (id, full_name, slug, person_type) VALUES (pg_temp.id('p_fresh'), 'Fresh Distributor', 'zzt-fresh', 'distributor');
  PERFORM pg_temp.article('a_p', 'Leader profile draft');
  INSERT INTO public.article_people (article_id, person_id) VALUES (pg_temp.id('a_p'), pg_temp.id('p_fresh'));
  UPDATE public.people SET is_public = true WHERE id = pg_temp.id('p_fresh');
  IF NOT EXISTS (SELECT 1 FROM public.public_people WHERE slug = 'zzt-fresh') THEN RAISE EXCEPTION 'not visible'; END IF;
$q$, 'not visible|eligib|public');
SELECT pg_temp.chk('P6 people', 'published article gives effective visibility; retiring removes it', $q$
  UPDATE public.people SET is_public = true WHERE id = pg_temp.id('p_dist');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.public_people WHERE slug = 'zzt-dist'), 'visible after publication');
  PERFORM pg_temp.state('a_enh', 'retired');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.public_people WHERE slug = 'zzt-dist'), 'hidden after retirement');
$q$);
SELECT pg_temp.chk('P6 people', 'no personal income field exists', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
    AND table_name IN ('people','company_people','public_people','public_company_people') AND column_name ~* '(income|earning|salary|compensation|pay)'), 'income');
$q$);
SELECT pg_temp.chk('P6 rankings', 'commercial / traffic metric rejected [negative]', $q$
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction, periodicity, normalization_method, allowed_source_tiers)
  VALUES ('sponsor_payments', 'Sponsor payments', 'Pagos', 'x', 'x', 'USD', 'higher', 'annual', 'min_max', '{tier_a}');
$q$, 'metric_not_commercial');
SELECT pg_temp.chk('P6 rankings', 'ranking tables carry no payment/partner/traffic inputs', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
    AND table_name IN ('ranking_entries','ranking_entry_metrics','metric_snapshots','ranking_editions') AND column_name ~* '(partner|payment|sponsor|advert|traffic|page_view)'), 'inputs');
$q$);
SELECT pg_temp.chk('P6 rankings', 'score is rebuilt from ranking_entry_metrics', $q$
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction, periodicity, normalization_method, allowed_source_tiers)
  VALUES ('zz_markets', 'Markets', 'Mercados', 'Operating markets', 'Mercados operativos', 'count', 'higher', 'annual', 'min_max', '{tier_a,tier_b}');
  INSERT INTO public.metric_snapshots (id, metric_key, company_id, value, captured_at, source_id, figure_basis, methodology_version)
  VALUES (pg_temp.id('ms1'), 'zz_markets', pg_temp.co('herbalife'), 90, '2026-03-31', pg_temp.id('s_reg'), 'company_reported', 'v1');
  INSERT INTO public.ranking_methodologies (id, slug, version, name_en, name_es, description_en, description_es)
  VALUES (pg_temp.id('meth'), 'zzt-m', '1', 'M', 'M', 'Weighted sum', 'Suma ponderada');
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind) VALUES (pg_temp.id('ed'), pg_temp.id('meth'), 'zzt-ed', 'E', 'E', 'company');
  INSERT INTO public.ranking_entries (id, edition_id, position, company_id) VALUES (pg_temp.id('e1'), pg_temp.id('ed'), 1, pg_temp.co('herbalife'));
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution) VALUES (pg_temp.id('e1'), pg_temp.id('ms1'), 90, 0.9, 0.5, 0.45);
  UPDATE public.ranking_entries SET score = 99 WHERE id = pg_temp.id('e1');
  PERFORM pg_temp.assert((SELECT score = (SELECT sum(contribution) FROM public.ranking_entry_metrics WHERE entry_id = pg_temp.id('e1')) FROM public.ranking_entries WHERE id = pg_temp.id('e1')), 'rebuilt');
$q$);

-- =====================================================================
-- PHASE 7 (inside the transaction): imported data untouched by the suite
-- =====================================================================
SELECT pg_temp.chk('P7 integrity', 'counts still 31 / 35 / 68 before rollback', $q$
  PERFORM pg_temp.assert((SELECT count(*) FROM public.companies) = 31 AND (SELECT count(*) FROM public.company_domains) = 35
    AND (SELECT count(*) FROM public.watchlist_items) = 71, 'counts (68 + 3 temporary items)');
$q$);

-- =====================================================================
-- REPORT
-- =====================================================================
SELECT (SELECT count(*) FILTER (WHERE ok) FROM t_results) AS passed,
       (SELECT count(*) FILTER (WHERE NOT ok) FROM t_results) AS failed,
       n, area, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result,
       CASE WHEN ok THEN '' ELSE left(detail, 200) END AS detail
FROM t_results ORDER BY n;
ROLLBACK;
