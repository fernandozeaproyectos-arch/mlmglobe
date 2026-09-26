-- =====================================================================
-- Block 3 repeatable guard tests.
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
-- =====================================================================
SELECT pg_temp.chk('fixtures', 'users, profiles, companies, media, settings, topics, author', $q$
  INSERT INTO auth.users (id, instance_id, aud, role, email)
  SELECT pg_temp.id(k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@block3.test.invalid'
  FROM unnest(ARRAY['u_admin','u_reviewer','u_editor','u_author','u_plain','u_new']) k;
  INSERT INTO public.profiles (id, full_name, role, active) VALUES
    (pg_temp.id('u_admin'), 'Admin', 'admin', true), (pg_temp.id('u_reviewer'), 'Reviewer', 'reviewer', true),
    (pg_temp.id('u_editor'), 'Editor', 'editor', true), (pg_temp.id('u_author'), 'Author', 'author', true),
    (pg_temp.id('u_plain'), 'Plain', NULL, false);
  PERFORM pg_temp.company('acme_parent', 'Acme Group Holdings Inc.');
  PERFORM pg_temp.company('acme', 'Acme Wellness LLC', 'acme_parent');
  PERFORM pg_temp.company('beta', 'Beta Nutrition S.A.');
  PERFORM pg_temp.company('gamma', 'Gamma Direct Ltd.');
  INSERT INTO public.company_domains (company_id, normalized_domain, domain_type, status, verified_at, verified_by)
  VALUES (pg_temp.id('acme_parent'), 'acmegroup-test.example', 'corporate', 'verified', now(), pg_temp.id('u_reviewer'));
  INSERT INTO public.media_assets (id, storage_path, rights_basis, alt_en, alt_es, mime_type) VALUES
    (pg_temp.id('img_fb'), 'zzt/fallback.jpg', 'owned', 'MLM Globe newsroom illustration', 'Ilustración de la redacción', 'image/jpeg'),
    (pg_temp.id('img_ok'), 'zzt/analysis.jpg', 'licensed', 'Chart of distributor growth', 'Gráfico de crecimiento', 'image/jpeg'),
    (pg_temp.id('img_en_only'), 'zzt/en-only.jpg', 'licensed', 'English alt only', NULL, 'image/jpeg');
  -- 0023: fixture images carry confirmed rights and a recorded source
  UPDATE public.media_assets SET rights_status = 'owned', image_source = 'MLM Globe test fixture' WHERE created_at >= now();
  INSERT INTO public.editorial_settings (default_article_image_id, fallback_alt_en, fallback_alt_es)
  VALUES (pg_temp.id('img_fb'), 'MLM Globe newsroom illustration', 'Ilustración de la redacción de MLM Globe');
  INSERT INTO public.topics (id, name_en, name_es, slug_en, slug_es, active, is_public) VALUES
    (pg_temp.id('topic_global'), 'Industry', 'Industria', 'zzt-industry', 'zzt-industria', true, true),
    (pg_temp.id('topic_hidden'), 'Hidden', 'Oculto', 'zzt-hidden', 'zzt-oculto', false, false);
  INSERT INTO public.authors (id, profile_id, display_name, slug) VALUES (pg_temp.id('auth1'), pg_temp.id('u_author'), 'Test Author', 'zzt-author');
  INSERT INTO public.people (id, full_name, slug, person_type) VALUES
    (pg_temp.id('p1'), 'Person One', 'zzt-p1', 'executive'), (pg_temp.id('p2'), 'Person Two', 'zzt-p2', 'field_leader'),
    (pg_temp.id('p3'), 'Person Three', 'zzt-p3', 'distributor');
$q$);

-- =====================================================================
-- PROFILES & DESKS
-- =====================================================================
SELECT pg_temp.chk('profiles', 'new user self-profile is inactive with no role', $q$
  PERFORM pg_temp.as_user('u_new');
  PERFORM public.ensure_my_profile('Newcomer');
  PERFORM pg_temp.assert((SELECT role IS NULL AND NOT active FROM public.profiles WHERE id = pg_temp.id('u_new')), 'inactive, no role');
$q$);
SELECT pg_temp.chk('profiles', 'self-insert cannot grant a role (forced to null/inactive)', $q$
  PERFORM pg_temp.as_user('u_new');
  UPDATE public.profiles SET full_name = 'Renamed' WHERE id = pg_temp.id('u_new');
  PERFORM pg_temp.assert((SELECT role IS NULL FROM public.profiles WHERE id = pg_temp.id('u_new')), 'still no role');
$q$);
SELECT pg_temp.chk('profiles', 'non-admin cannot change a role [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.profiles SET role = 'admin' WHERE id = pg_temp.id('u_editor');
$q$, 'only an administrator');
SELECT pg_temp.chk('profiles', 'non-admin cannot activate a profile [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.profiles SET active = true WHERE id = pg_temp.id('u_plain');
$q$, 'only an administrator');
SELECT pg_temp.chk('profiles', 'admin can activate and assign a role', $q$
  PERFORM pg_temp.as_user('u_admin');
  UPDATE public.profiles SET role = 'translator', active = true WHERE id = pg_temp.id('u_plain');
$q$);
SELECT pg_temp.chk('desks', 'one person covers several desks; role unchanged', $q$
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (pg_temp.id('u_author'), 'legal_compliance'), (pg_temp.id('u_author'), 'latam');
  PERFORM pg_temp.assert((SELECT role = 'author' FROM public.profiles WHERE id = pg_temp.id('u_author')), 'role still author');
  PERFORM pg_temp.assert((SELECT count(*) = 2 FROM public.profile_desks WHERE profile_id = pg_temp.id('u_author') AND active), 'two desks');
$q$);
SELECT pg_temp.chk('desks', 'changing the role leaves desk assignments intact', $q$
  PERFORM pg_temp.as_user('u_admin');
  UPDATE public.profiles SET role = 'reviewer' WHERE id = pg_temp.id('u_author');
  PERFORM pg_temp.assert((SELECT count(*) = 2 FROM public.profile_desks WHERE profile_id = pg_temp.id('u_author') AND active), 'desks unchanged');
  UPDATE public.profiles SET role = 'author' WHERE id = pg_temp.id('u_author');
$q$);
SELECT pg_temp.chk('desks', 'a desk does not grant a role (role-less profile keeps null role)', $q$
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (pg_temp.id('u_new'), 'direction');
  PERFORM pg_temp.assert((SELECT role IS NULL FROM public.profiles WHERE id = pg_temp.id('u_new')), 'no role');
$q$);
SELECT pg_temp.chk('desks', 'duplicate active desk assignment rejected [negative]', $q$
  INSERT INTO public.profile_desks (profile_id, desk) VALUES (pg_temp.id('u_author'), 'latam');
$q$, 'profile_desks_one_active');
SELECT pg_temp.chk('desks', 'desk history: close then reassign the same desk', $q$
  UPDATE public.profile_desks SET active = false, ends_at = current_date WHERE profile_id = pg_temp.id('u_author') AND desk = 'latam';
  INSERT INTO public.profile_desks (profile_id, desk, starts_at) VALUES (pg_temp.id('u_author'), 'latam', current_date + 1);
$q$);

-- =====================================================================
-- SOURCE TIERS
-- =====================================================================
SELECT pg_temp.chk('tiers', 'media accepts tier_c, tier_d and tier_e', $q$
  PERFORM pg_temp.src('t_media_c', 'media', 'tier_c', 'Daily Business', 'Some headline C');
  PERFORM pg_temp.src('t_media_d', 'media', 'tier_d', 'Trade Weekly', 'Some headline D');
  PERFORM pg_temp.src('t_media_e', 'media', 'tier_e', 'Anon Blog', 'Some headline E');
$q$);
SELECT pg_temp.chk('tiers', 'media rejects tier_a [negative]', $q$ PERFORM pg_temp.src('t_media_a', 'media', 'tier_a', 'X', 'T'); $q$, 'sources_tier_by_type');
SELECT pg_temp.chk('tiers', 'media rejects tier_b [negative]', $q$ PERFORM pg_temp.src('t_media_b', 'media', 'tier_b', 'X', 'T'); $q$, 'sources_tier_by_type');
SELECT pg_temp.chk('tiers', 'financial_report accepts tier_a and tier_b', $q$
  PERFORM pg_temp.src('t_fin_a', 'financial_report', 'tier_a', 'Audited 10-K', NULL, 'beta');
  PERFORM pg_temp.src('t_fin_b', 'financial_report', 'tier_b', 'Company annual review', NULL, 'beta');
$q$);
SELECT pg_temp.chk('tiers', 'financial_report rejects tier_c [negative]', $q$ PERFORM pg_temp.src('t_fin_c', 'financial_report', 'tier_c', 'X'); $q$, 'sources_tier_by_type');
SELECT pg_temp.chk('tiers', 'regulator rejects tier_b [negative]', $q$ PERFORM pg_temp.src('t_reg_b', 'regulator', 'tier_b', 'X'); $q$, 'sources_tier_by_type');
SELECT pg_temp.chk('tiers', 'press_release_service only tier_d; tier_c rejected [negative]', $q$ PERFORM pg_temp.src('t_prs_c', 'press_release_service', 'tier_c', 'Wire', 'T'); $q$, 'sources_tier_by_type');
SELECT pg_temp.chk('tiers', 'social_account accepts tier_d and tier_e', $q$
  PERFORM pg_temp.src('t_soc_d', 'social_account', 'tier_d', 'X account');
  PERFORM pg_temp.src('t_soc_e', 'social_account', 'tier_e', 'Y account');
$q$);
SELECT pg_temp.chk('tiers', 'media source requires source_title [negative]', $q$ PERFORM pg_temp.src('t_media_nt', 'media', 'tier_c', 'X'); $q$, 'sources_title_required');
SELECT pg_temp.chk('tiers', 'verified source requires verifier and date [negative]', $q$
  INSERT INTO public.sources (url, normalized_hostname, publication_name, source_type, tier, source_language, verification_status)
  VALUES ('https://v.src-test.example/a', 'v.src-test.example', 'X', 'court', 'tier_a', 'en', 'verified');
$q$, 'sources_verification');
SELECT pg_temp.chk('tiers', 'source_language must be BCP 47 [negative]', $q$
  INSERT INTO public.sources (url, normalized_hostname, publication_name, source_type, tier, source_language)
  VALUES ('https://l.src-test.example/a', 'l.src-test.example', 'X', 'court', 'tier_a', 'english');
$q$, 'source_language');
SELECT pg_temp.chk('tiers', 'BCP 47 codes pt, zh-Hant, pt-BR accepted', $q$
  PERFORM pg_temp.assert(public.is_valid_bcp47('pt') AND public.is_valid_bcp47('zh-Hant') AND public.is_valid_bcp47('pt-BR') AND public.is_valid_bcp47('id'), 'valid codes');
$q$);

-- =====================================================================
-- OFFICIAL DOMAINS
-- =====================================================================
SELECT pg_temp.chk('domains', 'domain input is normalized to a bare lowercase hostname', $q$
  INSERT INTO public.company_domains (id, company_id, normalized_domain, domain_type)
  VALUES (pg_temp.id('dom_acme'), pg_temp.id('acme'), 'HTTPS://WWW.Acme-Test.EXAMPLE:443/path?q=1', 'corporate');
  PERFORM pg_temp.assert((SELECT normalized_domain = 'acme-test.example' FROM public.company_domains WHERE id = pg_temp.id('dom_acme')), 'normalized');
$q$);
SELECT pg_temp.chk('domains', 'official_site on an unverified domain rejected [negative]', $q$
  PERFORM pg_temp.src('off_unv', 'official_site', 'tier_b', 'Acme', NULL, 'acme', true, 'https://acme-test.example/about');
$q$, 'not a verified domain');
SELECT pg_temp.chk('domains', 'verified domain requires verifier and date [negative]', $q$
  UPDATE public.company_domains SET status = 'verified' WHERE id = pg_temp.id('dom_acme');
$q$, 'company_domains_verification');
SELECT pg_temp.chk('domains', 'reviewer verifies the company domain', $q$
  UPDATE public.company_domains SET status = 'verified', verified_at = now(), verified_by = pg_temp.id('u_reviewer'),
    evidence_url = 'https://acmegroup-test.example/brands' WHERE id = pg_temp.id('dom_acme');
$q$);
SELECT pg_temp.chk('domains', 'domain verification alone creates no fact evidence', $q$
  PERFORM pg_temp.assert((SELECT count(*) = 0 FROM public.company_fact_sources WHERE company_id = pg_temp.id('acme')), 'no evidence rows');
  PERFORM pg_temp.assert(public.company_fact_raw_value(pg_temp.id('acme'), 'legal_name') IS NOT NULL, 'raw value exists');
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.id('acme'), 'legal_name') IS NULL, 'not public');
$q$);
SELECT pg_temp.chk('domains', 'newsroom on a verified ancestor-company subdomain accepted', $q$
  PERFORM pg_temp.src('s_news_acme', 'newsroom', 'tier_b', 'Acme Group Newsroom', 'Acme release one', 'acme', true, 'https://news.acmegroup-test.example/release-1');
$q$);
SELECT pg_temp.chk('domains', 'official_site of another company''s domain rejected [negative]', $q$
  PERFORM pg_temp.src('off_beta', 'official_site', 'tier_b', 'Beta', NULL, 'beta', true, 'https://acme-test.example/beta');
$q$, 'not a verified domain');
SELECT pg_temp.chk('domains', 'lookalike hostname (evilacme-test.example) rejected [negative]', $q$
  PERFORM pg_temp.src('off_evil', 'official_site', 'tier_b', 'Acme', NULL, 'acme', true, 'https://evilacme-test.example/about');
$q$, 'not a verified domain');
SELECT pg_temp.chk('domains', 'official_site without company rejected [negative]', $q$
  PERFORM pg_temp.src('off_nocomp', 'official_site', 'tier_b', 'Acme', NULL, NULL, true, 'https://acme-test.example/x');
$q$, 'sources_official_company|not a verified domain');

-- =====================================================================
-- DYNAMIC FACTS
-- =====================================================================
SELECT pg_temp.chk('facts', 'admin-created fields are dynamic', $q$
  INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, storage, evidence_policy) VALUES
    ('zz_employees', 'Employees', 'Empleados', 'integer', 'dynamic', 'official_or_authoritative'),
    ('zz_registry_no', 'Registry number', 'Número de registro', 'text', 'dynamic', 'authoritative_external');
$q$);
SELECT pg_temp.chk('facts', 'new field cannot be core_column [negative]', $q$
  INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, storage, evidence_policy)
  VALUES ('zz_hq', 'HQ', 'Sede', 'text', 'core_column', 'official_company');
$q$, 'company_fact_fields_storage');
SELECT pg_temp.chk('facts', 'is_public can never be a fact [negative]', $q$
  INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, evidence_policy) VALUES ('is_public', 'a', 'b', 'boolean', 'official_company');
$q$, 'company_fact_fields_not_is_public');
SELECT pg_temp.chk('facts', 'value must match value_type [negative]', $q$
  INSERT INTO public.company_fact_values (company_id, field_key, value_jsonb) VALUES (pg_temp.id('acme'), 'zz_employees', '"many"');
$q$, 'does not match type');
SELECT pg_temp.chk('facts', 'valid dynamic value accepted', $q$
  INSERT INTO public.company_fact_values (id, company_id, field_key, value_jsonb) VALUES (pg_temp.id('fv1'), pg_temp.id('acme'), 'zz_employees', '1200');
$q$);
SELECT pg_temp.chk('facts', 'second current value rejected [negative]', $q$
  INSERT INTO public.company_fact_values (company_id, field_key, value_jsonb) VALUES (pg_temp.id('acme'), 'zz_employees', '1300');
$q$, 'company_fact_values_one_current');
SELECT pg_temp.chk('facts', 'value cannot be overwritten [negative]', $q$
  UPDATE public.company_fact_values SET value_jsonb = '1300' WHERE id = pg_temp.id('fv1');
$q$, 'historical');
SELECT pg_temp.chk('facts', 'history retained: close then add new current value', $q$
  UPDATE public.company_fact_values SET is_current = false, valid_to = current_date WHERE id = pg_temp.id('fv1');
  INSERT INTO public.company_fact_values (id, company_id, field_key, value_jsonb, valid_from) VALUES (pg_temp.id('fv2'), pg_temp.id('acme'), 'zz_employees', '1300', current_date);
  PERFORM pg_temp.assert((SELECT count(*) = 2 FROM public.company_fact_values WHERE company_id = pg_temp.id('acme') AND field_key = 'zz_employees'), 'two rows');
$q$);
SELECT pg_temp.chk('facts', 'core field values are not stored dynamically [negative]', $q$
  INSERT INTO public.company_fact_values (company_id, field_key, value_jsonb) VALUES (pg_temp.id('acme'), 'legal_name', '"X"');
$q$, 'core column');
SELECT pg_temp.chk('facts', 'country-typed value must be an existing ISO code [negative]', $q$
  INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, evidence_policy) VALUES ('zz_hq_country', 'HQ country', 'País sede', 'country', 'official_company');
  INSERT INTO public.company_fact_values (company_id, field_key, value_jsonb) VALUES (pg_temp.id('acme'), 'zz_hq_country', '"XX"');
$q$, 'does not match type');
SELECT pg_temp.chk('facts', 'media source cannot evidence legal_name [negative]', $q$
  INSERT INTO public.company_fact_sources (company_id, field_key, source_id) VALUES (pg_temp.id('acme'), 'legal_name', pg_temp.id('t_media_c'));
$q$, 'evidence policy');
SELECT pg_temp.chk('facts', 'dynamic evidence requires fact_value_id [negative]', $q$
  PERFORM pg_temp.src('reg_beta', 'business_registry', 'tier_a', 'State Registry', NULL, 'beta');
  INSERT INTO public.company_fact_sources (company_id, field_key, source_id) VALUES (pg_temp.id('beta'), 'zz_employees', pg_temp.id('reg_beta'));
$q$, 'requires fact_value_id');
SELECT pg_temp.chk('facts', 'fact_value_id must belong to the same company [negative]', $q$
  PERFORM pg_temp.src('reg_beta2', 'business_registry', 'tier_a', 'State Registry', NULL, 'beta');
  INSERT INTO public.company_fact_sources (company_id, field_key, fact_value_id, source_id) VALUES (pg_temp.id('beta'), 'zz_employees', pg_temp.id('fv2'), pg_temp.id('reg_beta2'));
$q$, 'company_fact_sources_value_fk');
SELECT pg_temp.chk('facts', 'verified business registry evidences legal_name', $q$
  PERFORM pg_temp.src('s_reg_beta', 'business_registry', 'tier_a', 'State Registry', NULL, 'beta');
  INSERT INTO public.company_fact_sources (company_id, field_key, source_id) VALUES (pg_temp.id('beta'), 'legal_name', pg_temp.id('s_reg_beta'));
$q$);
SELECT pg_temp.chk('facts', 'unverified registry cannot evidence a fact [negative]', $q$
  PERFORM pg_temp.src('s_reg_unv', 'business_registry', 'tier_a', 'State Registry', NULL, 'gamma', false);
  INSERT INTO public.company_fact_sources (company_id, field_key, source_id) VALUES (pg_temp.id('gamma'), 'legal_name', pg_temp.id('s_reg_unv'));
$q$, 'evidence policy');
SELECT pg_temp.chk('facts', 'official source cannot evidence authoritative_external field [negative]', $q$
  INSERT INTO public.company_fact_values (id, company_id, field_key, value_jsonb) VALUES (pg_temp.id('fv_reg'), pg_temp.id('acme'), 'zz_registry_no', '"R-123"');
  INSERT INTO public.company_fact_sources (company_id, field_key, fact_value_id, source_id) VALUES (pg_temp.id('acme'), 'zz_registry_no', pg_temp.id('fv_reg'), pg_temp.id('s_news_acme'));
$q$, 'evidence policy');

-- =====================================================================
-- REVIEWER CONFIRMATION WORKFLOW
-- =====================================================================
SELECT pg_temp.chk('reviewer', 'non-reviewer cannot confirm official sources [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.review_confirm_official_source(pg_temp.id('acme'), 'https://acme-test.example/about', 'Acme', 'en', ARRAY['legal_name']);
$q$, 'only an active reviewer');
SELECT pg_temp.chk('reviewer', 'root URL requires explicit confirmation [negative]', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM public.review_confirm_official_source(pg_temp.id('acme'), 'https://acme-test.example/', 'Acme', 'en', ARRAY['legal_name']);
$q$, 'root URL requires');
SELECT pg_temp.chk('reviewer', 'empty field selection rejected [negative]', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM public.review_confirm_official_source(pg_temp.id('acme'), 'https://acme-test.example/about', 'Acme', 'en', ARRAY[]::text[]);
$q$, 'select at least one');
SELECT pg_temp.chk('reviewer', 'unknown field rejected [negative]', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM public.review_confirm_official_source(pg_temp.id('acme'), 'https://acme-test.example/about', 'Acme', 'en', ARRAY['legal_name','nope']);
$q$, 'unknown or inactive field');
SELECT pg_temp.chk('reviewer', 'batch containing an authoritative_external field rejected entirely [negative]', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM public.review_confirm_official_source(pg_temp.id('acme'), 'https://acme-test.example/about', 'Acme', 'en', ARRAY['legal_name','zz_registry_no']);
$q$, 'does not satisfy evidence policy');
SELECT pg_temp.chk('reviewer', 'nothing persisted by the rejected batch', $q$
  PERFORM pg_temp.assert((SELECT count(*) = 0 FROM public.sources WHERE url = 'https://acme-test.example/about'), 'no source');
  PERFORM pg_temp.assert((SELECT count(*) = 0 FROM public.company_fact_sources WHERE company_id = pg_temp.id('acme')), 'no evidence');
$q$);
SELECT pg_temp.chk('reviewer', 'reviewer confirms exact page and selected fields only', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  INSERT INTO t_ids VALUES ('s_official', public.review_confirm_official_source(pg_temp.id('acme'),
    'https://acme-test.example/about', 'Acme Wellness', 'en', ARRAY['legal_name','trade_name','zz_employees']));
  PERFORM pg_temp.assert((SELECT source_type = 'official_site' AND tier = 'tier_b' AND verification_status = 'verified'
                          AND verified_by = pg_temp.id('u_reviewer') FROM public.sources WHERE id = pg_temp.id('s_official')), 'verified official_site');
  PERFORM pg_temp.assert((SELECT count(*) = 3 FROM public.company_fact_sources WHERE source_id = pg_temp.id('s_official')), 'three evidence rows');
  PERFORM pg_temp.assert((SELECT fact_value_id = pg_temp.id('fv2') FROM public.company_fact_sources WHERE source_id = pg_temp.id('s_official') AND field_key = 'zz_employees'), 'current dynamic value linked');
  PERFORM pg_temp.assert(NOT public.company_fact_has_evidence(pg_temp.id('acme'), 'category'), 'unselected field untouched');
  PERFORM pg_temp.assert(NOT public.company_fact_has_evidence(pg_temp.id('acme'), 'founded_year'), 'unselected field untouched');
$q$);
SELECT pg_temp.chk('reviewer', 'repeat with same canonical URL is idempotent (reuses source, no duplicate links)', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM pg_temp.assert(public.review_confirm_official_source(pg_temp.id('acme'),
    'HTTPS://acme-test.example/about?utm_source=newsletter#team', 'Acme Wellness', 'en', ARRAY['legal_name','trade_name']) = pg_temp.id('s_official'), 'same id');
  PERFORM pg_temp.assert((SELECT count(*) = 1 FROM public.sources WHERE url = 'https://acme-test.example/about'), 'one source');
  PERFORM pg_temp.assert((SELECT count(*) = 3 FROM public.company_fact_sources WHERE source_id = pg_temp.id('s_official')), 'still three');
$q$);

-- =====================================================================
-- PUBLIC FACT FILTERING
-- =====================================================================
SELECT pg_temp.chk('public facts', 'imported unsourced fact stays out of public output', $q$
  UPDATE public.companies SET founded_year = 1999, category = 'Wellness' WHERE id = pg_temp.id('acme');
  PERFORM pg_temp.assert(public.company_fact_raw_value(pg_temp.id('acme'), 'founded_year') = '1999'::jsonb, 'raw');
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.id('acme'), 'founded_year') IS NULL, 'hidden');
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.id('acme'), 'legal_name') = '"Acme Wellness LLC"'::jsonb, 'legal name now public');
$q$);
SELECT pg_temp.chk('public facts', 'fact appears once compatible evidence is attached', $q$
  PERFORM pg_temp.as_user('u_reviewer');
  PERFORM public.review_confirm_official_source(pg_temp.id('acme'), 'https://acme-test.example/about', 'Acme Wellness', 'en', ARRAY['founded_year']);
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.id('acme'), 'founded_year') = '1999'::jsonb, 'visible');
$q$);
SELECT pg_temp.chk('public facts', 'closed dynamic value is not public; only the current one', $q$
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.id('acme'), 'zz_employees') = '1300'::jsonb, 'current value');
$q$);
SELECT pg_temp.chk('public facts', 'company without evidenced legal_name cannot go public [negative]', $q$
  UPDATE public.companies SET is_public = true WHERE id = pg_temp.id('gamma');
$q$, 'cannot be public');
SELECT pg_temp.chk('public facts', 'company with evidenced required facts goes public', $q$
  UPDATE public.companies SET is_public = true WHERE id = pg_temp.id('acme');
$q$);
SELECT pg_temp.chk('public facts', 'tightening the catalogue does not unpublish an existing company', $q$
  UPDATE public.company_fact_fields SET required_for_publication = true WHERE key = 'category';
  UPDATE public.companies SET status = 'active', trade_name = 'Acme' WHERE id = pg_temp.id('acme');
  PERFORM pg_temp.assert((SELECT is_public FROM public.companies WHERE id = pg_temp.id('acme')), 'still public');
  PERFORM pg_temp.assert(public.company_fact_evidenced_value(pg_temp.id('acme'), 'category') IS NULL, 'category still hidden');
$q$);
SELECT pg_temp.chk('public facts', 'tightened catalogue applies to the next is_public attempt [negative]', $q$
  UPDATE public.companies SET is_public = true WHERE id = pg_temp.id('beta');
$q$, 'category');
SELECT pg_temp.chk('public facts', 'restore catalogue', $q$
  UPDATE public.company_fact_fields SET required_for_publication = false WHERE key = 'category';
$q$);
SELECT pg_temp.chk('public facts', 'ownership cycle rejected [negative]', $q$
  UPDATE public.companies SET parent_company_id = pg_temp.id('acme') WHERE id = pg_temp.id('acme_parent');
$q$, 'cycle');

-- =====================================================================
-- ARTICLE SOURCES
-- =====================================================================
SELECT pg_temp.chk('articles', 'source fixtures', $q$
  PERFORM pg_temp.src('s_trade', 'media', 'tier_d', 'Trade Weekly', 'Acme expands into Peru with new hub');
  PERFORM pg_temp.src('s_trade2', 'media', 'tier_d', 'Rival Digest', 'Acme faces distributor complaints');
  PERFORM pg_temp.src('s_prs', 'press_release_service', 'tier_d', 'NewsWire', 'Acme announces summer convention');
  PERFORM pg_temp.src('s_e', 'social_account', 'tier_e', 'Anonymous forum', 'Rumour thread');
  PERFORM pg_temp.src('s_media_c', 'media', 'tier_c', 'Daily Business', 'Industry roundup');
  PERFORM pg_temp.src('s_media_unv', 'media', 'tier_c', 'Daily Business', 'Unverified piece', NULL, false);
  PERFORM pg_temp.src('s_reg', 'regulator', 'tier_a', 'Consumer Protection Authority');
  PERFORM pg_temp.src('s_stmt_acme', 'company_statement', 'tier_b', 'Acme spokesperson', NULL, 'acme');
$q$);
SELECT pg_temp.chk('routine', 'routine article publishes from one tier_d primary with original headline (fallback image)', $q$
  PERFORM pg_temp.article('a_trade', 'Acme opens Lima distribution hub');
  PERFORM pg_temp.attach('a_trade', 's_trade', 'primary');
  PERFORM pg_temp.topic('a_trade', 'topic_global');
  PERFORM pg_temp.state('a_trade', 'in_review');
  PERFORM pg_temp.state('a_trade', 'published');
  PERFORM pg_temp.assert((SELECT published_at IS NOT NULL AND featured_image_id IS NULL FROM public.articles WHERE id = pg_temp.id('a_trade')), 'published with fallback');
  PERFORM pg_temp.assert(public.is_public_citation_role('primary') AND public.is_public_citation_role('attribution'), 'citation roles are public');
$q$);
SELECT pg_temp.chk('routine', 'identical headline (after normalization) rejected [negative]', $q$
  PERFORM pg_temp.article('a_copy', '  ACME expands into Peru, with new hub! ');
  PERFORM pg_temp.attach('a_copy', 's_trade', 'primary');
$q$, 'headline must be original');
SELECT pg_temp.chk('routine', 'retitling to the source headline rejected [negative]', $q$
  UPDATE public.articles SET title = 'Acme expands into Peru with new hub.' WHERE id = pg_temp.id('a_trade');
$q$, 'headline must be original');
SELECT pg_temp.chk('routine', 'tier_d as attribution on a routine story publishes', $q$
  PERFORM pg_temp.article('a_attr', 'Acme convention draws record crowd');
  PERFORM pg_temp.attach('a_attr', 's_media_c', 'primary');
  PERFORM pg_temp.attach('a_attr', 's_prs', 'attribution');
  PERFORM pg_temp.topic('a_attr', 'topic_global');
  PERFORM pg_temp.state('a_attr', 'in_review');
  PERFORM pg_temp.state('a_attr', 'published');
$q$);
SELECT pg_temp.chk('routine', 'tier_d hidden as supporting on a routine story blocks publication [negative]', $q$
  PERFORM pg_temp.article('a_hide', 'Acme summer event preview');
  PERFORM pg_temp.attach('a_hide', 's_media_c', 'primary');
  PERFORM pg_temp.attach('a_hide', 's_prs', 'supporting');
  PERFORM pg_temp.topic('a_hide', 'topic_global');
  PERFORM pg_temp.state('a_hide', 'in_review');
  PERFORM pg_temp.state('a_hide', 'published');
$q$, 'tier_d_requires_public_citation_role');
SELECT pg_temp.chk('routine', 'tier_d as background rejected at attach [negative]', $q$
  PERFORM pg_temp.article('a_bg', 'Acme background test');
  PERFORM pg_temp.attach('a_bg', 's_prs', 'background');
$q$, 'only be attached as primary, attribution or supporting');
SELECT pg_temp.chk('routine', 'public citation of a live article cannot be suppressed [negative]', $q$
  UPDATE public.article_sources SET role = 'supporting' WHERE article_id = pg_temp.id('a_attr') AND source_id = pg_temp.id('s_prs');
$q$, 'cannot be removed or suppressed');
SELECT pg_temp.chk('tier_e', 'tier_e attach as primary rejected [negative]', $q$
  PERFORM pg_temp.article('a_e1', 'Rumour test one');
  PERFORM pg_temp.attach('a_e1', 's_e', 'primary');
$q$, 'tier_e sources can never');
SELECT pg_temp.chk('tier_e', 'tier_e attach as background rejected [negative]', $q$
  PERFORM pg_temp.article('a_e2', 'Rumour test two');
  PERFORM pg_temp.attach('a_e2', 's_e', 'background');
$q$, 'tier_e sources can never');
SELECT pg_temp.chk('tier_e', 'tier_e attached as a response source rejected [negative]', $q$
  PERFORM pg_temp.article('a_e3', 'Rumour test three');
  INSERT INTO public.article_companies (article_id, company_id) VALUES (pg_temp.id('a_e3'), pg_temp.id('acme'));
  INSERT INTO public.article_responses (article_id, company_id, response_status, source_id) VALUES (pg_temp.id('a_e3'), pg_temp.id('acme'), 'received', pg_temp.id('s_e'));
$q$, 'tier_e sources can never');
SELECT pg_temp.chk('primary', 'second primary source rejected [negative]', $q$
  PERFORM pg_temp.article('a_2p', 'Two primaries test');
  PERFORM pg_temp.attach('a_2p', 's_media_c', 'primary');
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (pg_temp.id('a_2p'), pg_temp.id('s_trade2'), 'primary');
$q$, 'article_sources_one_primary');
SELECT pg_temp.chk('primary', 'primary_source_id must match attached primary [negative]', $q$
  PERFORM pg_temp.article('a_mis', 'Mismatch test');
  INSERT INTO public.article_sources (article_id, source_id, role) VALUES (pg_temp.id('a_mis'), pg_temp.id('s_media_c'), 'primary');
$q$, 'must match the attached primary');
SELECT pg_temp.chk('primary', 'no primary source blocks publication [negative]', $q$
  PERFORM pg_temp.article('a_nop', 'No primary test');
  PERFORM pg_temp.topic('a_nop', 'topic_global');
  PERFORM pg_temp.state('a_nop', 'in_review');
  PERFORM pg_temp.state('a_nop', 'published');
$q$, 'exactly_one_primary_source');
SELECT pg_temp.chk('primary', 'unverified primary blocks publication [negative]', $q$
  PERFORM pg_temp.article('a_unv', 'Unverified primary test');
  PERFORM pg_temp.attach('a_unv', 's_media_unv', 'primary');
  PERFORM pg_temp.topic('a_unv', 'topic_global');
  PERFORM pg_temp.state('a_unv', 'in_review');
  PERFORM pg_temp.state('a_unv', 'published');
$q$, 'primary_source_unverified');

-- =====================================================================
-- SUBJECTS, IMAGES, CLASSIFICATION, WORKFLOW
-- =====================================================================
SELECT pg_temp.chk('subjects', 'topic-only global story publishes', $q$
  PERFORM pg_temp.article('a_topic', 'Global direct selling outlook');
  PERFORM pg_temp.attach('a_topic', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_topic', 'topic_global');
  PERFORM pg_temp.state('a_topic', 'in_review');
  PERFORM pg_temp.state('a_topic', 'published');
$q$);
SELECT pg_temp.chk('subjects', 'inactive/non-public topic alone is not a subject [negative]', $q$
  PERFORM pg_temp.article('a_hidden', 'Hidden topic story');
  PERFORM pg_temp.attach('a_hidden', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_hidden', 'topic_hidden');
  PERFORM pg_temp.state('a_hidden', 'in_review');
  PERFORM pg_temp.state('a_hidden', 'published');
$q$, 'no_subject');
SELECT pg_temp.chk('subjects', 'country-only story publishes', $q$
  PERFORM pg_temp.article('a_cty', 'Peru regulator consultation opens');
  PERFORM pg_temp.attach('a_cty', 's_media_c', 'primary');
  INSERT INTO public.article_countries (article_id, country_id) VALUES (pg_temp.id('a_cty'), pg_temp.cty('PE'));
  PERFORM pg_temp.state('a_cty', 'in_review');
  PERFORM pg_temp.state('a_cty', 'published');
$q$);
SELECT pg_temp.chk('images', 'analysis without custom image blocked [negative]', $q$
  PERFORM pg_temp.article('a_an', 'Why distributor counts are falling', 'analysis');
  PERFORM pg_temp.attach('a_an', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_an', 'topic_global');
  PERFORM pg_temp.state('a_an', 'in_review');
  PERFORM pg_temp.state('a_an', 'published');
$q$, 'analysis_requires_custom_image');
SELECT pg_temp.chk('images', 'analysis with custom image and alt text publishes', $q$
  PERFORM pg_temp.article('a_an2', 'What the new filings reveal', 'analysis');
  UPDATE public.articles SET featured_image_id = pg_temp.id('img_ok') WHERE id = pg_temp.id('a_an2');
  PERFORM pg_temp.attach('a_an2', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_an2', 'topic_global');
  PERFORM pg_temp.state('a_an2', 'in_review');
  PERFORM pg_temp.state('a_an2', 'published');
$q$);
SELECT pg_temp.chk('images', 'custom image lacking alt in the article language blocked [negative]', $q$
  PERFORM pg_temp.article('a_es', 'Acme abre centro en Lima', 'news', 'editorial', NULL, 'es');
  UPDATE public.articles SET featured_image_id = pg_temp.id('img_en_only') WHERE id = pg_temp.id('a_es');
  PERFORM pg_temp.attach('a_es', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_es', 'topic_global');
  PERFORM pg_temp.state('a_es', 'in_review');
  PERFORM pg_temp.state('a_es', 'published');
$q$, 'featured_image_alt_missing');
SELECT pg_temp.chk('images', 'fallback alt text cannot be empty or decorative [negative]', $q$
  UPDATE public.editorial_settings SET fallback_alt_en = 'decorative';
$q$, 'fallback_alt_en');
SELECT pg_temp.chk('images', 'only an administrator changes the site-wide fallback [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.editorial_settings SET fallback_alt_en = 'Another description of the image';
$q$, 'only an administrator');
SELECT pg_temp.chk('classification', 'release with editorial nature rejected [negative]', $q$
  PERFORM pg_temp.article('a_rel1', 'Release test', 'release', 'editorial');
$q$, 'articles_release_classification');
SELECT pg_temp.chk('classification', 'partner without partner_type rejected [negative]', $q$
  PERFORM pg_temp.article('a_rel2', 'Partner test', 'news', 'partner');
$q$, 'articles_partner_type_iff_partner');
SELECT pg_temp.chk('classification', 'editorial with partner_type rejected [negative]', $q$
  PERFORM pg_temp.article('a_rel3', 'Partner type test', 'news', 'editorial', 'sponsored_article');
$q$, 'articles_partner_type_iff_partner');
SELECT pg_temp.chk('classification', 'press_release_distribution with non-release format rejected [negative]', $q$
  PERFORM pg_temp.article('a_rel4', 'Wire test', 'news', 'partner', 'press_release_distribution');
$q$, 'articles_release_classification');
SELECT pg_temp.chk('classification', 'release format with sponsored_article rejected [negative]', $q$
  PERFORM pg_temp.article('a_rel5', 'Sponsored release test', 'release', 'partner', 'sponsored_article');
$q$, 'articles_release_classification');
SELECT pg_temp.chk('classification', 'paid distributed release (release/partner/press_release_distribution) publishes', $q$
  PERFORM pg_temp.article('a_release', 'Acme names new chief science officer', 'release', 'partner', 'press_release_distribution');
  PERFORM pg_temp.attach('a_release', 's_prs', 'primary');
  INSERT INTO public.article_people (article_id, person_id) VALUES (pg_temp.id('a_release'), pg_temp.id('p3'));
  PERFORM pg_temp.state('a_release', 'in_review');
  PERFORM pg_temp.state('a_release', 'published');
$q$);
SELECT pg_temp.chk('classification', 'editorial brief based on a release stays editorial', $q$
  PERFORM pg_temp.article('a_brief', 'Acme schedules summer convention in Orlando', 'brief', 'editorial');
$q$);
SELECT pg_temp.chk('html', 'script in body rejected [negative]', $q$
  PERFORM pg_temp.article('a_xss', 'XSS test');
  UPDATE public.articles SET body_html = '<p>x</p><script>alert(1)</script>' WHERE id = pg_temp.id('a_xss');
$q$, 'unsafe|articles_body_html_check');
SELECT pg_temp.chk('html', 'inline handler and javascript: URL rejected [negative]', $q$
  PERFORM pg_temp.article('a_xss2', 'XSS test two');
  UPDATE public.articles SET body_html = '<a href="JaVa script:alert(1)" onmouseover="x">x</a>' WHERE id = pg_temp.id('a_xss2');
$q$, 'unsafe|articles_body_html_check');
SELECT pg_temp.chk('workflow', 'draft -> published directly rejected [negative]', $q$
  PERFORM pg_temp.article('a_skip', 'Skip review test');
  PERFORM pg_temp.attach('a_skip', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_skip', 'topic_global');
  PERFORM pg_temp.state('a_skip', 'published');
$q$, 'transition draft -> published is not allowed');
SELECT pg_temp.chk('workflow', 'published -> draft rejected [negative]', $q$
  PERFORM pg_temp.state('a_topic', 'draft');
$q$, 'is not allowed');
SELECT pg_temp.chk('workflow', 'articles must start in draft [negative]', $q$
  INSERT INTO public.articles (article_language, title, slug, format, nature, author_id, state)
  VALUES ('en', 'Start test', 'zzt-start', 'news', 'editorial', pg_temp.id('auth1'), 'published');
$q$, 'published_at|start in draft|articles_published_needs_time');
SELECT pg_temp.chk('workflow', 'scheduling in the past rejected [negative]', $q$
  PERFORM pg_temp.article('a_sched', 'Acme quarterly update');
  PERFORM pg_temp.attach('a_sched', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_sched', 'topic_global');
  PERFORM pg_temp.state('a_sched', 'in_review');
  UPDATE public.articles SET state = 'scheduled', scheduled_for = now() - interval '1 hour' WHERE id = pg_temp.id('a_sched');
$q$, 'future scheduled_for');
SELECT pg_temp.chk('workflow', 'future schedule accepted; scheduler publishes when due', $q$
  PERFORM pg_temp.article('a_sched', 'Acme quarterly update');
  PERFORM pg_temp.attach('a_sched', 's_media_c', 'primary');
  PERFORM pg_temp.topic('a_sched', 'topic_global');
  PERFORM pg_temp.state('a_sched', 'in_review');
  UPDATE public.articles SET state = 'scheduled', scheduled_for = now() + interval '1 day' WHERE id = pg_temp.id('a_sched');
  UPDATE public.articles SET scheduled_for = now() - interval '5 minutes' WHERE id = pg_temp.id('a_sched');
  PERFORM pg_temp.assert((SELECT bool_and(published) FROM public.publish_due_articles() WHERE article_id = pg_temp.id('a_sched')), 'scheduler published');
  PERFORM pg_temp.assert((SELECT state = 'published' AND published_at = scheduled_for FROM public.articles WHERE id = pg_temp.id('a_sched')), 'published_at = scheduled_for');
$q$);
SELECT pg_temp.chk('workflow', 'published_at never silently overwritten [negative]', $q$
  UPDATE public.articles SET published_at = now() WHERE id = pg_temp.id('a_sched');
$q$, 'immutable');
SELECT pg_temp.chk('workflow', 'published_at survives correction and retirement', $q$
  INSERT INTO public.article_corrections (article_id, correction_text, previous_snapshot) VALUES (pg_temp.id('a_trade'), 'Corrected the hub opening date.', '{}');
  PERFORM pg_temp.state('a_trade', 'corrected');
  PERFORM pg_temp.assert((SELECT published_at IS NOT NULL FROM public.articles WHERE id = pg_temp.id('a_trade')), 'kept');
$q$);
SELECT pg_temp.chk('workflow', 'correction preserves the complete previous snapshot', $q$
  PERFORM pg_temp.assert((SELECT previous_snapshot->>'title' = 'Acme opens Lima distribution hub' AND previous_snapshot ? 'body_html'
                            AND previous_snapshot->>'state' = 'published'
                          FROM public.article_corrections WHERE article_id = pg_temp.id('a_trade')), 'snapshot');
$q$);
SELECT pg_temp.chk('workflow', 'corrections are append-only [negative]', $q$
  UPDATE public.article_corrections SET correction_text = 'changed' WHERE article_id = pg_temp.id('a_trade');
$q$, 'append-only');
SELECT pg_temp.chk('workflow', 'every transition is logged in article_state_history', $q$
  PERFORM pg_temp.assert((SELECT array_agg(to_state::text ORDER BY changed_at, id) @> ARRAY['draft','in_review','published','corrected']
                          FROM public.article_state_history WHERE article_id = pg_temp.id('a_trade')), 'history');
  PERFORM pg_temp.assert((SELECT count(*) = 4 FROM public.article_state_history WHERE article_id = pg_temp.id('a_trade')), 'four rows');
$q$);
SELECT pg_temp.chk('workflow', 'state history is append-only [negative]', $q$
  DELETE FROM public.article_state_history WHERE article_id = pg_temp.id('a_trade');
$q$, 'append-only');
SELECT pg_temp.chk('advisory', 'advisories never block publication and are internal', $q$
  PERFORM pg_temp.assert(public.article_advisories(pg_temp.id('a_topic')) @> ARRAY['dek_missing','translation_missing','custom_image_recommended'], 'advisories listed');
  PERFORM pg_temp.assert((SELECT state = 'published' FROM public.articles WHERE id = pg_temp.id('a_topic')), 'still published');
$q$);

-- =====================================================================
-- ENHANCED RISK
-- =====================================================================
SELECT pg_temp.chk('enhanced', 'regulator source forces enhanced risk', $q$
  PERFORM pg_temp.article('a_enh', 'Regulator opens inquiry into Acme marketing');
  PERFORM pg_temp.attach('a_enh', 's_reg', 'primary');
  INSERT INTO public.article_companies (article_id, company_id) VALUES (pg_temp.id('a_enh'), pg_temp.id('acme'));
  PERFORM pg_temp.assert((SELECT editorial_risk = 'enhanced' AND risk_reason LIKE 'Forced:%' FROM public.articles WHERE id = pg_temp.id('a_enh')), 'forced');
  PERFORM pg_temp.state('a_enh', 'pending_verification');
  PERFORM pg_temp.state('a_enh', 'in_review');
$q$);
SELECT pg_temp.chk('enhanced', 'court and securities_filing sources also force enhanced', $q$
  PERFORM pg_temp.src('s_court', 'court', 'tier_a', 'District Court');
  PERFORM pg_temp.src('s_filing', 'securities_filing', 'tier_a', 'Securities Filing System');
  PERFORM pg_temp.article('a_court', 'Court test story');
  PERFORM pg_temp.article('a_filing', 'Filing test story');
  PERFORM pg_temp.attach('a_court', 's_court', 'supporting');
  PERFORM pg_temp.attach('a_filing', 's_filing', 'document');
  PERFORM pg_temp.assert((SELECT bool_and(editorial_risk = 'enhanced') FROM public.articles WHERE id IN (pg_temp.id('a_court'), pg_temp.id('a_filing'))), 'forced');
$q$);
SELECT pg_temp.chk('enhanced', 'lowering rejected while a forcing source is attached [negative]', $q$
  UPDATE public.articles SET editorial_risk = 'routine', risk_reason = 'Editor believes this is routine coverage.' WHERE id = pg_temp.id('a_enh');
$q$, 'forcing conditions');
SELECT pg_temp.chk('enhanced', 'enhanced article with no response_required subject rejected [negative]', $q$
  PERFORM pg_temp.state('a_enh', 'published');
$q$, 'enhanced_requires_response_subject');
SELECT pg_temp.chk('enhanced', 'one marked subject with a response row publishes (fallback image, tier_d attribution)', $q$
  UPDATE public.article_companies SET response_required = true WHERE article_id = pg_temp.id('a_enh');
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.id('acme'), 'requested', now());
  UPDATE public.article_responses SET response_status = 'declined' WHERE article_id = pg_temp.id('a_enh') AND company_id = pg_temp.id('acme');
  PERFORM pg_temp.attach('a_enh', 's_trade', 'attribution');
  PERFORM pg_temp.state('a_enh', 'published');
  PERFORM pg_temp.assert((SELECT featured_image_id IS NULL AND state = 'published' FROM public.articles WHERE id = pg_temp.id('a_enh')), 'published on fallback');
$q$);
SELECT pg_temp.chk('enhanced', 'marked subject cannot be detached silently [negative]', $q$
  DELETE FROM public.article_responses WHERE article_id = pg_temp.id('a_enh');
  DELETE FROM public.article_companies WHERE article_id = pg_temp.id('a_enh');
$q$, 'response_required');
SELECT pg_temp.chk('enhanced', 'subject with a response row cannot be detached [negative]', $q$
  UPDATE public.article_companies SET response_required = false WHERE article_id = pg_temp.id('a_enh');
  DELETE FROM public.article_companies WHERE article_id = pg_temp.id('a_enh');
$q$, 'foreign key');
SELECT pg_temp.chk('enhanced', 'two marked subjects with only one response rejected [negative]', $q$
  PERFORM pg_temp.article('a_two', 'Regulator names two companies');
  PERFORM pg_temp.attach('a_two', 's_reg', 'primary');
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES
    (pg_temp.id('a_two'), pg_temp.id('acme'), true), (pg_temp.id('a_two'), pg_temp.id('beta'), true);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_two'), pg_temp.id('acme'), 'requested', now() - interval '49 hours');
  UPDATE public.article_responses SET response_status = 'declined' WHERE article_id = pg_temp.id('a_two') AND company_id = pg_temp.id('acme');
  PERFORM pg_temp.state('a_two', 'pending_verification');
  PERFORM pg_temp.state('a_two', 'in_review');
  PERFORM pg_temp.state('a_two', 'published');
$q$, 'missing_response_record');
SELECT pg_temp.chk('enhanced', 'response for a subject not attached to the article rejected [negative]', $q$
  PERFORM pg_temp.article('a_resp', 'Response attachment test');
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_resp'), pg_temp.id('gamma'), 'requested', now());
$q$, 'article_responses_company_attached');
SELECT pg_temp.chk('enhanced', 'duplicate response for one subject rejected [negative]', $q$
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_enh'), pg_temp.id('acme'), 'requested', now() - interval '49 hours');
  UPDATE public.article_responses SET response_status = 'received' WHERE article_id = pg_temp.id('a_enh') AND company_id = pg_temp.id('acme');
$q$, 'article_responses_company_uniq|received|requested first');
SELECT pg_temp.chk('enhanced', 'received response requires text or source [negative]', $q$
  PERFORM pg_temp.article('a_rcv', 'Received test');
  INSERT INTO public.article_people (article_id, person_id, response_required) VALUES (pg_temp.id('a_rcv'), pg_temp.id('p1'), true);
  INSERT INTO public.article_responses (article_id, person_id, response_status, requested_at) VALUES (pg_temp.id('a_rcv'), pg_temp.id('p1'), 'requested', now() - interval '49 hours');
  UPDATE public.article_responses SET response_status = 'received' WHERE article_id = pg_temp.id('a_rcv') AND person_id = pg_temp.id('p1');
$q$, 'article_responses_received');
SELECT pg_temp.chk('enhanced', 'enhanced article with tier_d primary rejected [negative]', $q$
  PERFORM pg_temp.article('a_enh_d', 'Distributors allege unpaid bonuses at Acme');
  UPDATE public.articles SET editorial_risk = 'enhanced', risk_reason = 'Material allegations' WHERE id = pg_temp.id('a_enh_d');
  PERFORM pg_temp.attach('a_enh_d', 's_trade2', 'primary');
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_enh_d'), pg_temp.id('acme'), true);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_enh_d'), pg_temp.id('acme'), 'requested', now() - interval '49 hours');
  UPDATE public.article_responses SET response_status = 'no_response' WHERE article_id = pg_temp.id('a_enh_d') AND company_id = pg_temp.id('acme');
  PERFORM pg_temp.state('a_enh_d', 'pending_verification');
  PERFORM pg_temp.state('a_enh_d', 'in_review');
  PERFORM pg_temp.state('a_enh_d', 'published');
$q$, 'enhanced_primary_must_be_tier_a_or_b');
SELECT pg_temp.chk('enhanced', 'enhanced article skipping pending_verification rejected [negative]', $q$
  PERFORM pg_temp.article('a_nopend', 'Court filing names Acme');
  PERFORM pg_temp.attach('a_nopend', 's_reg', 'primary');
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_nopend'), pg_temp.id('acme'), true);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_nopend'), pg_temp.id('acme'), 'requested', now());
  PERFORM pg_temp.state('a_nopend', 'in_review');
  PERFORM pg_temp.state('a_nopend', 'published');
$q$, 'enhanced_requires_pending_verification');
SELECT pg_temp.chk('enhanced', 'setup: enhanced story on a company release', $q$
  PERFORM pg_temp.article('a_indep', 'Acme disputes claims about its compensation plan');
  UPDATE public.articles SET editorial_risk = 'enhanced' WHERE id = pg_temp.id('a_indep');
  PERFORM pg_temp.attach('a_indep', 's_news_acme', 'primary');
  PERFORM pg_temp.attach('a_indep', 's_stmt_acme', 'statement');
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (pg_temp.id('a_indep'), pg_temp.id('acme'), true);
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at) VALUES (pg_temp.id('a_indep'), pg_temp.id('acme'), 'requested', now() - interval '1 hour');
  UPDATE public.article_responses SET response_status = 'received', response_text = 'Acme rejects the claims.', received_at = now() WHERE article_id = pg_temp.id('a_indep');
  PERFORM pg_temp.state('a_indep', 'pending_verification');
  PERFORM pg_temp.state('a_indep', 'in_review');
$q$);
SELECT pg_temp.chk('enhanced', 'raising risk needs no justification', $q$
  PERFORM pg_temp.assert((SELECT editorial_risk = 'enhanced' AND risk_reason IS NULL FROM public.articles WHERE id = pg_temp.id('a_indep')), 'raised without reason');
$q$);
SELECT pg_temp.chk('enhanced', 'two releases from the same company do not satisfy independence [negative]', $q$
  PERFORM pg_temp.assert(NOT public.sources_independent(pg_temp.id('s_news_acme'), pg_temp.id('s_stmt_acme')), 'not independent');
  PERFORM pg_temp.state('a_indep', 'published');
$q$, 'enhanced_requires_independent_source_or_tier_a_primary');
SELECT pg_temp.chk('enhanced', 'independent tier_c source satisfies corroboration', $q$
  PERFORM pg_temp.assert(public.sources_independent(pg_temp.id('s_news_acme'), pg_temp.id('s_media_c')), 'independent');
  PERFORM pg_temp.attach('a_indep', 's_media_c', 'supporting');
  PERFORM pg_temp.state('a_indep', 'published');
$q$);
SELECT pg_temp.chk('enhanced', 'setup: human-selected enhanced story', $q$
  PERFORM pg_temp.article('a_lower', 'Conflicting accounts of Acme launch date');
  UPDATE public.articles SET editorial_risk = 'enhanced', risk_reason = 'Conflicting accounts' WHERE id = pg_temp.id('a_lower');
  PERFORM pg_temp.attach('a_lower', 's_media_c', 'primary');
$q$);
SELECT pg_temp.chk('enhanced', 'lowering without a reason rejected [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.articles SET editorial_risk = 'routine', risk_reason = NULL WHERE id = pg_temp.id('a_lower');
$q$, 'at least 20 characters');
SELECT pg_temp.chk('enhanced', 'lowering with a short reason rejected [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.articles SET editorial_risk = 'routine', risk_reason = 'Resolved.' WHERE id = pg_temp.id('a_lower');
$q$, 'at least 20 characters');
SELECT pg_temp.chk('enhanced', 'valid lowering records actor and timestamp and is logged', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.articles SET editorial_risk = 'routine', risk_reason = 'Company confirmed a single launch date in writing.' WHERE id = pg_temp.id('a_lower');
  PERFORM pg_temp.assert((SELECT risk_lowered_by = pg_temp.id('u_editor') AND risk_lowered_at IS NOT NULL FROM public.articles WHERE id = pg_temp.id('a_lower')), 'recorded');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.editorial_activity_log l WHERE l.table_name = 'articles' AND l.action = 'UPDATE'
      AND l.actor_id = pg_temp.id('u_editor') AND l.previous_snapshot->>'editorial_risk' = 'enhanced'
      AND l.new_snapshot->>'editorial_risk' = 'routine' AND l.new_snapshot->>'risk_lowered_by' = pg_temp.id('u_editor')::text
      AND (l.new_snapshot->>'id')::uuid = pg_temp.id('a_lower')), 'activity log');
$q$);
SELECT pg_temp.chk('enhanced', 'activity log is append-only [negative]', $q$
  DELETE FROM public.editorial_activity_log;
$q$, 'append-only');
SELECT pg_temp.chk('enhanced', 'forced-enhanced routine article cannot publish as routine [negative]', $q$
  PERFORM pg_temp.assert(public.article_publication_blockers(pg_temp.id('a_court')) @> ARRAY['enhanced_requires_pending_verification'], 'enhanced rules apply');
  UPDATE public.articles SET editorial_risk = 'routine', risk_reason = 'Trying to bypass the forcing condition.' WHERE id = pg_temp.id('a_court');
$q$, 'forcing conditions');

-- =====================================================================
-- MONITORING
-- =====================================================================
SELECT pg_temp.chk('monitoring', 'active item must be verified [negative]', $q$
  INSERT INTO public.watchlist_items (source_key, label, kind, source_type_on_conversion, url, normalized_url, normalized_hostname, tier, source_language, cadence, desk, status)
  VALUES ('zz-unv', 'Unverified', 'media_outlet', 'media', 'https://unv-test.example/', 'x', 'x.example', 'tier_c', 'en', 'daily', 'global_monitoring', 'active');
$q$, 'watch_active_requires_verified');
SELECT pg_temp.chk('monitoring', 'verification fields follow verification_status exactly [negative]', $q$
  INSERT INTO public.watchlist_items (source_key, label, kind, source_type_on_conversion, url, normalized_url, normalized_hostname, tier, source_language, cadence, desk, verified_by)
  VALUES ('zz-half', 'Half', 'media_outlet', 'media', 'https://half-test.example/', 'x', 'x.example', 'tier_c', 'en', 'daily', 'global_monitoring', pg_temp.id('u_reviewer'));
$q$, 'watch_verification');
SELECT pg_temp.chk('monitoring', 'company-scoped kind requires company [negative]', $q$
  PERFORM pg_temp.watch('w_nocomp', 'company_newsroom', 'newsroom', 'tier_b', 'https://nocomp-test.example/news', NULL, false);
$q$, 'watch_company_scope');
SELECT pg_temp.chk('monitoring', 'country-scoped kind requires country [negative]', $q$
  PERFORM pg_temp.watch('w_nocty', 'regulator', 'regulator', 'tier_a', 'https://nocty-test.example/', NULL, false);
$q$, 'watch_country_scope');
SELECT pg_temp.chk('monitoring', 'query_template needs exactly one {query} [negative]', $q$
  PERFORM pg_temp.watch('w_q', 'media_outlet', 'media', 'tier_c', 'https://q-test.example/search?q=', NULL, false);
  UPDATE public.watchlist_items SET query_template = 'https://q-test.example/search?q={query}&b={query}' WHERE id = pg_temp.id('w_q');
$q$, 'watch_query_template');
SELECT pg_temp.chk('monitoring', 'URL normalization keeps empty meaningful params, drops tracking', $q$
  PERFORM pg_temp.watch('w_norm', 'media_outlet', 'media', 'tier_c', 'HTTPS://News-Test.example:443//search//?q=&utm_source=x&fbclid=1#top', NULL, false);
  PERFORM pg_temp.assert((SELECT normalized_url = 'https://news-test.example/search/?q=' AND normalized_hostname = 'news-test.example'
                          FROM public.watchlist_items WHERE id = pg_temp.id('w_norm')), 'normalized');
  UPDATE public.watchlist_items SET query_template = 'https://news-test.example/search?q={query}' WHERE id = pg_temp.id('w_norm');
$q$);
SELECT pg_temp.chk('monitoring', 'duplicate logical row (same normalized URL) rejected [negative]', $q$
  PERFORM pg_temp.watch('w_norm_dup', 'media_outlet', 'media', 'tier_c', 'https://news-test.example/search/?q=&utm_campaign=y', NULL, false);
  UPDATE public.watchlist_items SET query_template = 'https://news-test.example/search?q={query}' WHERE id = pg_temp.id('w_norm_dup');
$q$, 'watchlist_items_logical_uniq');
SELECT pg_temp.chk('monitoring', 'active verified item gets next_due_at; paused has none', $q$
  PERFORM pg_temp.watch('w_rival', 'media_outlet', 'media', 'tier_d', 'https://rival-test.example/', NULL, true, true);
  PERFORM pg_temp.assert((SELECT next_due_at IS NOT NULL FROM public.watchlist_items WHERE id = pg_temp.id('w_rival')), 'due');
  PERFORM pg_temp.assert((SELECT next_due_at IS NULL FROM public.watchlist_items WHERE id = pg_temp.id('w_norm')), 'paused not due');
$q$);
SELECT pg_temp.chk('monitoring', 'URL change on same source_key resets verification and pauses', $q$
  PERFORM pg_temp.watch('w_move', 'media_outlet', 'media', 'tier_c', 'https://move-test.example/old', NULL, true);
  UPDATE public.watchlist_items SET url = 'https://move-test.example/new' WHERE id = pg_temp.id('w_move');
  PERFORM pg_temp.assert((SELECT status = 'paused' AND verification_status = 'unverified' AND verified_by IS NULL AND next_due_at IS NULL
                          FROM public.watchlist_items WHERE id = pg_temp.id('w_move')), 'reset');
$q$);
SELECT pg_temp.chk('monitoring', 'verified URL update on same source_key stays active', $q$
  UPDATE public.watchlist_items SET url = 'https://move-test.example/newer', status = 'active', verification_status = 'verified',
    verified_by = pg_temp.id('u_reviewer'), verified_at = now() + interval '1 second' WHERE id = pg_temp.id('w_move');
  PERFORM pg_temp.assert((SELECT status = 'active' AND normalized_url = 'https://move-test.example/newer' AND next_due_at IS NOT NULL
                          FROM public.watchlist_items WHERE id = pg_temp.id('w_move')), 'kept verified');
$q$);
SELECT pg_temp.chk('monitoring', 'source_key cannot change [negative]', $q$
  UPDATE public.watchlist_items SET source_key = 'renamed-key' WHERE id = pg_temp.id('w_move');
$q$, 'source_key');
SELECT pg_temp.chk('monitoring', 'check on an inactive (paused) source rejected [negative]', $q$
  INSERT INTO public.watch_checks (watchlist_item_id, result) VALUES (pg_temp.id('w_norm'), 'no_findings');
$q$, 'active, verified');
SELECT pg_temp.chk('monitoring', 'findings check without signals rejected [negative]', $q$
  INSERT INTO public.watch_checks (watchlist_item_id, result) VALUES (pg_temp.id('w_rival'), 'findings');
$q$, 'requires at least one signal');
SELECT pg_temp.chk('monitoring', 'findings check with a signal accepted; last_checked_at updated', $q$
  PERFORM pg_temp.signal('sig_comp', 'w_rival', 'Rival Weekly: Acme lands in Peru', 'https://rival-test.example/acme-peru?utm_source=rss');
  PERFORM pg_temp.assert((SELECT last_checked_at IS NOT NULL AND next_due_at > last_checked_at FROM public.watchlist_items WHERE id = pg_temp.id('w_rival')), 'touched');
$q$);
SELECT pg_temp.chk('monitoring', 'no_findings check with a signal rejected [negative]', $q$
  INSERT INTO public.watch_checks (id, watchlist_item_id, result) VALUES (pg_temp.id('chk_nf'), pg_temp.id('w_rival'), 'no_findings');
  INSERT INTO public.watch_signals (watch_check_id, watchlist_item_id, headline) VALUES (pg_temp.id('chk_nf'), pg_temp.id('w_rival'), 'Should not exist');
$q$, 'cannot have signals');
SELECT pg_temp.chk('monitoring', 'no_findings check without signals accepted', $q$
  INSERT INTO public.watch_checks (watchlist_item_id, result) VALUES (pg_temp.id('w_rival'), 'no_findings');
$q$);
SELECT pg_temp.chk('monitoring', 'error check without message rejected [negative]', $q$
  INSERT INTO public.watch_checks (watchlist_item_id, result) VALUES (pg_temp.id('w_rival'), 'error');
$q$, 'watch_checks_error');
SELECT pg_temp.chk('monitoring', 'error check stores its error message', $q$
  INSERT INTO public.watch_checks (id, watchlist_item_id, result, error_message) VALUES (pg_temp.id('chk_err'), pg_temp.id('w_rival'), 'error', 'HTTP 503 from source');
  PERFORM pg_temp.assert((SELECT error_message = 'HTTP 503 from source' FROM public.watch_checks WHERE id = pg_temp.id('chk_err')), 'stored');
$q$);
SELECT pg_temp.chk('monitoring', 'checks are immutable history [negative]', $q$
  UPDATE public.watch_checks SET notes = 'edit' WHERE id = pg_temp.id('chk_err');
$q$, 'append-only');
SELECT pg_temp.chk('monitoring', 'signal and check must share the watchlist item [negative]', $q$
  PERFORM pg_temp.watch('w_other', 'media_outlet', 'media', 'tier_c', 'https://other-test.example/', NULL, true);
  INSERT INTO public.watch_signals (watch_check_id, watchlist_item_id, headline) VALUES (pg_temp.id('sig_comp_check'), pg_temp.id('w_other'), 'Mismatch');
$q$, 'watch_signals_check_same_item');
SELECT pg_temp.chk('monitoring', 'converted signal requires an article [negative]', $q$
  UPDATE public.watch_signals SET status = 'converted', triaged_by = pg_temp.id('u_editor'), triaged_at = now() WHERE id = pg_temp.id('sig_comp');
$q$, 'watch_signals_converted');
SELECT pg_temp.chk('monitoring', 'discarded signal requires a reason [negative]', $q$
  UPDATE public.watch_signals SET status = 'discarded', triaged_by = pg_temp.id('u_editor'), triaged_at = now() WHERE id = pg_temp.id('sig_comp');
$q$, 'watch_signals_discarded');
SELECT pg_temp.chk('monitoring', 'immediate priority requires an allowed reason [negative]', $q$
  UPDATE public.watch_signals SET priority = 'immediate' WHERE id = pg_temp.id('sig_comp');
$q$, 'watch_signals_immediate');
SELECT pg_temp.chk('monitoring', 'immediate priority with lawsuit reason accepted; discard with reason accepted', $q$
  PERFORM pg_temp.signal('sig_law', 'w_rival', 'Lawsuit filed against Beta', 'https://rival-test.example/beta-suit');
  UPDATE public.watch_signals SET priority = 'immediate', immediate_reason = 'lawsuit' WHERE id = pg_temp.id('sig_law');
  UPDATE public.watch_signals SET status = 'discarded', discard_reason = 'Duplicate of an existing lead', triaged_by = pg_temp.id('u_editor'), triaged_at = now() WHERE id = pg_temp.id('sig_law');
$q$);
SELECT pg_temp.chk('monitoring', 'refresh_watch_next_due is stable (second run changes nothing)', $q$
  PERFORM public.refresh_watch_next_due();
  PERFORM pg_temp.assert(public.refresh_watch_next_due() = 0, 'idempotent');
$q$);

-- ---------- signal conversion ----------
SELECT pg_temp.chk('conversion', 'non-editor cannot convert [negative]', $q$
  PERFORM pg_temp.article('a_comp', 'Acme begins operations in Peru');
  PERFORM pg_temp.as_user('u_author');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_comp'), pg_temp.id('a_comp'));
$q$, 'only an active editor');
SELECT pg_temp.chk('conversion', 'competitor tier_d conversion: source reused/created, headline carried, primary, publishes', $q$
  PERFORM pg_temp.article('a_comp', 'Acme begins operations in Peru');
  PERFORM pg_temp.topic('a_comp', 'topic_global');
  PERFORM pg_temp.as_user('u_editor');
  INSERT INTO t_ids VALUES ('s_comp', public.convert_signal_to_article(pg_temp.id('sig_comp'), pg_temp.id('a_comp')));
  PERFORM pg_temp.assert((SELECT tier = 'tier_d' AND source_title = 'Rival Weekly: Acme lands in Peru' AND url = 'https://rival-test.example/acme-peru'
                          FROM public.sources WHERE id = pg_temp.id('s_comp')), 'source');
  PERFORM pg_temp.assert((SELECT role = 'primary' FROM public.article_sources WHERE article_id = pg_temp.id('a_comp') AND source_id = pg_temp.id('s_comp')), 'primary');
  PERFORM pg_temp.assert((SELECT status = 'converted' AND article_id = pg_temp.id('a_comp') AND source_id = pg_temp.id('s_comp') FROM public.watch_signals WHERE id = pg_temp.id('sig_comp')), 'signal kept');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.watch_checks WHERE id = pg_temp.id('sig_comp_check')), 'check kept');
  PERFORM pg_temp.state('a_comp', 'in_review');
  PERFORM pg_temp.state('a_comp', 'published');
$q$);
SELECT pg_temp.chk('conversion', 'converted signal cannot be converted again [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_comp'), pg_temp.id('a_topic'));
$q$, 'already converted');
SELECT pg_temp.chk('conversion', 'competitor conversion with copied headline rejected [negative]', $q$
  PERFORM pg_temp.signal('sig_cfo', 'w_rival', 'Acme hires new CFO', 'https://rival-test.example/acme-cfo');
  PERFORM pg_temp.article('a_cfo', 'ACME Hires New CFO.');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_cfo'), pg_temp.id('a_cfo'));
$q$, 'headline must be original');
SELECT pg_temp.chk('conversion', 'tier_d on enhanced story attaches as attribution; primary refused', $q$
  PERFORM pg_temp.signal('sig_enh', 'w_rival', 'Rival: complaints mount at Acme', 'https://rival-test.example/acme-complaints');
  PERFORM pg_temp.article('a_enh_conv', 'Distributors file complaints over Acme bonuses');
  UPDATE public.articles SET editorial_risk = 'enhanced' WHERE id = pg_temp.id('a_enh_conv');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_enh'), pg_temp.id('a_enh_conv'));
  PERFORM pg_temp.assert((SELECT role = 'attribution' FROM public.article_sources WHERE article_id = pg_temp.id('a_enh_conv')), 'attribution');
  PERFORM pg_temp.assert(public.article_publication_blockers(pg_temp.id('a_enh_conv')) @> ARRAY['enhanced_primary_must_be_tier_a_or_b'], 'needs tier a/b primary');
$q$);
SELECT pg_temp.chk('conversion', 'tier_d forced as primary on enhanced story rejected [negative]', $q$
  PERFORM pg_temp.signal('sig_enh2', 'w_rival', 'Rival: more complaints at Acme', 'https://rival-test.example/acme-complaints-2');
  PERFORM pg_temp.article('a_enh_conv2', 'Complaints over Acme bonuses widen');
  UPDATE public.articles SET editorial_risk = 'enhanced' WHERE id = pg_temp.id('a_enh_conv2');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_enh2'), pg_temp.id('a_enh_conv2'), 'primary');
$q$, 'only as attribution or supporting');
SELECT pg_temp.chk('conversion', 'tier_e conversion creates no source and no attachment', $q$
  PERFORM pg_temp.watch('w_social', 'social_account', 'social_account', 'tier_e', 'https://social-test.example/acme', 'acme', true);
  PERFORM pg_temp.signal('sig_e', 'w_social', 'Anonymous post claims Acme layoffs', 'https://social-test.example/acme/post/1');
  PERFORM pg_temp.article('a_e', 'Acme reorganises regional team');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM pg_temp.assert(public.convert_signal_to_article(pg_temp.id('sig_e'), pg_temp.id('a_e')) IS NULL, 'no source id');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.article_sources WHERE article_id = pg_temp.id('a_e')), 'no attachment');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.sources WHERE url LIKE 'https://social-test.example/%'), 'no source');
  PERFORM pg_temp.assert((SELECT status = 'converted' AND source_id IS NULL FROM public.watch_signals WHERE id = pg_temp.id('sig_e')), 'lead kept in signals');
$q$);
SELECT pg_temp.chk('conversion', 'tier_c conversion attaches as primary', $q$
  PERFORM pg_temp.watch('w_media', 'media_outlet', 'media', 'tier_c', 'https://daily-test.example/', NULL, true);
  PERFORM pg_temp.signal('sig_c', 'w_media', 'Daily: Beta enters Mexico', 'https://daily-test.example/beta-mexico');
  PERFORM pg_temp.article('a_c', 'Beta launches in Mexico');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_c'), pg_temp.id('a_c'));
  PERFORM pg_temp.assert((SELECT role = 'primary' FROM public.article_sources WHERE article_id = pg_temp.id('a_c')), 'primary');
$q$);
SELECT pg_temp.chk('conversion', 'legal-review signal forces enhanced risk; lowering blocked', $q$
  PERFORM pg_temp.signal('sig_legal', 'w_media', 'Daily: Acme sued by distributors', 'https://daily-test.example/acme-suit');
  UPDATE public.watch_signals SET requires_legal_review = true WHERE id = pg_temp.id('sig_legal');
  PERFORM pg_temp.article('a_legal', 'Distributors sue Acme over bonus plan');
  PERFORM pg_temp.as_user('u_editor');
  PERFORM public.convert_signal_to_article(pg_temp.id('sig_legal'), pg_temp.id('a_legal'));
  PERFORM pg_temp.assert((SELECT editorial_risk = 'enhanced' FROM public.articles WHERE id = pg_temp.id('a_legal')), 'forced');
  PERFORM pg_temp.assert(public.article_forcing_conditions(pg_temp.id('a_legal')) = ARRAY['signal_requires_legal_review'], 'condition');
$q$);
SELECT pg_temp.chk('conversion', 'lowering a legal-review story rejected [negative]', $q$
  PERFORM pg_temp.as_user('u_editor');
  UPDATE public.articles SET editorial_risk = 'routine', risk_reason = 'Editor thinks the lawsuit is minor news.' WHERE id = pg_temp.id('a_legal');
$q$, 'forcing conditions');

-- =====================================================================
-- MARKETS & AFFILIATIONS
-- =====================================================================
SELECT pg_temp.chk('affiliations', 'market without source rejected [negative]', $q$
  INSERT INTO public.company_markets (company_id, country_id, status) VALUES (pg_temp.id('acme'), pg_temp.cty('PE'), 'operating');
$q$, 'source_id');
SELECT pg_temp.chk('affiliations', 'market with tier_e source rejected [negative]', $q$
  INSERT INTO public.company_markets (company_id, country_id, status, source_id) VALUES (pg_temp.id('acme'), pg_temp.cty('PE'), 'operating', pg_temp.id('s_e'));
$q$, 'tier_e');
SELECT pg_temp.chk('affiliations', 'exit before entry rejected [negative]', $q$
  INSERT INTO public.company_markets (company_id, country_id, status, source_id, entry_date, exit_date) VALUES (pg_temp.id('acme'), pg_temp.cty('PE'), 'withdrawn', pg_temp.id('s_media_c'), '2024-05-01', '2024-01-01');
$q$, 'company_markets_dates');
SELECT pg_temp.chk('affiliations', 'sourced market and affiliation accepted', $q$
  INSERT INTO public.company_markets (company_id, country_id, status, source_id, entry_date) VALUES (pg_temp.id('acme'), pg_temp.cty('PE'), 'operating', pg_temp.id('s_media_c'), '2024-05-01');
  INSERT INTO public.company_people (person_id, company_id, role_title, source_id, start_date) VALUES (pg_temp.id('p1'), pg_temp.id('acme'), 'Chief Executive Officer', pg_temp.id('s_news_acme'), '2023-01-01');
$q$);
SELECT pg_temp.chk('affiliations', 'affiliation end before start rejected [negative]', $q$
  INSERT INTO public.company_people (person_id, company_id, role_title, source_id, start_date, end_date) VALUES (pg_temp.id('p2'), pg_temp.id('acme'), 'Leader', pg_temp.id('s_media_c'), '2024-01-01', '2023-01-01');
$q$, 'company_people_dates');
SELECT pg_temp.chk('affiliations', 'affiliation with tier_e source rejected [negative]', $q$
  INSERT INTO public.company_people (person_id, company_id, role_title, source_id) VALUES (pg_temp.id('p2'), pg_temp.id('acme'), 'Leader', pg_temp.id('s_e'));
$q$, 'tier_e');

-- =====================================================================
-- METRICS & RANKINGS
-- =====================================================================
SELECT pg_temp.chk('metrics', 'commercial metric key rejected [negative]', $q$
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction, periodicity, normalization_method, allowed_source_tiers)
  VALUES ('sponsor_payments', 'Sponsor payments', 'Pagos', 'x', 'x', 'USD', 'higher', 'annual', 'min_max', '{tier_a}');
$q$, 'metric_not_commercial');
SELECT pg_temp.chk('metrics', 'internal page views metric rejected [negative]', $q$
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction, periodicity, normalization_method, allowed_source_tiers)
  VALUES ('reader_interest', 'Page views', 'Visitas', 'x', 'x', 'count', 'higher', 'monthly', 'min_max', '{tier_a}');
$q$, 'metric_not_commercial');
SELECT pg_temp.chk('metrics', 'tier_e can never be an allowed metric tier [negative]', $q$
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction, periodicity, normalization_method, allowed_source_tiers)
  VALUES ('zz_rumours', 'Rumours', 'Rumores', 'x', 'x', 'count', 'higher', 'annual', 'none', '{tier_d,tier_e}');
$q$, 'allowed_source_tiers');
SELECT pg_temp.chk('metrics', 'valid metric definitions', $q$
  INSERT INTO public.metric_definitions (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction, periodicity, normalization_method, allowed_source_tiers) VALUES
  ('zz_revenue', 'Reported revenue', 'Ingresos reportados', 'Annual revenue', 'Ingresos anuales', 'USD', 'higher', 'annual', 'min_max', '{tier_a,tier_b}'),
  ('zz_markets', 'Markets', 'Mercados', 'Operating markets', 'Mercados operativos', 'count', 'higher', 'annual', 'min_max', '{tier_a,tier_b,tier_c}');
$q$);
SELECT pg_temp.chk('metrics', 'snapshot with two entity combinations rejected [negative]', $q$
  INSERT INTO public.metric_snapshots (metric_key, company_id, person_id, value, captured_at, source_id, figure_basis, methodology_version)
  VALUES ('zz_revenue', pg_temp.id('acme'), pg_temp.id('p1'), 1, '2026-01-01', pg_temp.id('s_reg'), 'company_reported', 'v1');
$q$, 'metric_snapshots_entity');
SELECT pg_temp.chk('metrics', 'snapshot source tier not allowed by metric rejected [negative]', $q$
  INSERT INTO public.metric_snapshots (metric_key, company_id, value, captured_at, source_id, figure_basis, methodology_version)
  VALUES ('zz_revenue', pg_temp.id('acme'), 1, '2026-01-01', pg_temp.id('s_media_c'), 'company_reported', 'v1');
$q$, 'not allowed for metric');
SELECT pg_temp.chk('metrics', 'audited figure requires tier_a source [negative]', $q$
  INSERT INTO public.metric_snapshots (metric_key, company_id, value, captured_at, source_id, figure_basis, methodology_version)
  VALUES ('zz_revenue', pg_temp.id('beta'), 1, '2026-01-01', pg_temp.id('t_fin_b'), 'audited', 'v1');
$q$, 'audited figures require');
SELECT pg_temp.chk('metrics', 'valid snapshots for companies, company+country and person', $q$
  INSERT INTO public.metric_snapshots (id, metric_key, company_id, country_id, person_id, value, captured_at, source_id, figure_basis, methodology_version) VALUES
  (pg_temp.id('ms_acme'), 'zz_revenue', pg_temp.id('acme'), NULL, NULL, 5000, '2026-03-31', pg_temp.id('s_reg'), 'audited', 'v1'),
  (pg_temp.id('ms_beta'), 'zz_revenue', pg_temp.id('beta'), NULL, NULL, 3000, '2026-03-31', pg_temp.id('t_fin_a'), 'audited', 'v1'),
  (pg_temp.id('ms_late'), 'zz_revenue', pg_temp.id('gamma'), NULL, NULL, 100, '2026-12-31', pg_temp.id('s_reg'), 'company_reported', 'v1'),
  (pg_temp.id('ms_acme_pe'), 'zz_markets', pg_temp.id('acme'), pg_temp.cty('PE'), NULL, 12, '2026-03-31', pg_temp.id('s_media_c'), 'editorially_estimated', 'v1'),
  (pg_temp.id('ms_p1'), 'zz_markets', NULL, NULL, pg_temp.id('p1'), 4, '2026-03-31', pg_temp.id('s_media_c'), 'company_reported', 'v1');
$q$);
SELECT pg_temp.chk('rankings', 'methodology, company edition and entries', $q$
  INSERT INTO public.ranking_methodologies (id, slug, version, name_en, name_es, description_en, description_es)
  VALUES (pg_temp.id('meth'), 'zzt-global-revenue', '2026.1', 'Global revenue', 'Ingresos globales', 'Weighted sum', 'Suma ponderada');
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind)
  VALUES (pg_temp.id('ed'), pg_temp.id('meth'), 'zzt-2026', 'Top 2026', 'Top 2026', 'company');
  INSERT INTO public.ranking_entries (id, edition_id, position, company_id) VALUES
    (pg_temp.id('e_acme'), pg_temp.id('ed'), 1, pg_temp.id('acme')), (pg_temp.id('e_beta'), pg_temp.id('ed'), 2, pg_temp.id('beta'));
$q$);
SELECT pg_temp.chk('rankings', 'duplicate company participant rejected [negative]', $q$
  INSERT INTO public.ranking_entries (edition_id, position, company_id) VALUES (pg_temp.id('ed'), 3, pg_temp.id('acme'));
$q$, 'ranking_entries_uniq_company');
SELECT pg_temp.chk('rankings', 'duplicate position rejected [negative]', $q$
  INSERT INTO public.ranking_entries (edition_id, position, company_id) VALUES (pg_temp.id('ed'), 1, pg_temp.id('gamma'));
$q$, 'ranking_entries_position');
SELECT pg_temp.chk('rankings', 'participant kind must match the edition [negative]', $q$
  INSERT INTO public.ranking_entries (edition_id, position, country_id) VALUES (pg_temp.id('ed'), 3, pg_temp.cty('PE'));
$q$, 'participant_kind');
SELECT pg_temp.chk('rankings', 'company+country edition: distinct pairs ok, duplicate pair rejected [negative]', $q$
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind) VALUES (pg_temp.id('ed_cc'), pg_temp.id('meth'), 'zzt-cc', 'CC', 'CC', 'company_country');
  INSERT INTO public.ranking_entries (edition_id, position, company_id, country_id) VALUES
    (pg_temp.id('ed_cc'), 1, pg_temp.id('acme'), pg_temp.cty('PE')), (pg_temp.id('ed_cc'), 2, pg_temp.id('acme'), pg_temp.cty('MX'));
  INSERT INTO public.ranking_entries (edition_id, position, company_id, country_id) VALUES (pg_temp.id('ed_cc'), 3, pg_temp.id('acme'), pg_temp.cty('PE'));
$q$, 'ranking_entries_uniq_company_country');
SELECT pg_temp.chk('rankings', 'country edition duplicate rejected [negative]', $q$
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind) VALUES (pg_temp.id('ed_ct'), pg_temp.id('meth'), 'zzt-ct', 'CT', 'CT', 'country');
  INSERT INTO public.ranking_entries (edition_id, position, country_id) VALUES (pg_temp.id('ed_ct'), 1, pg_temp.cty('PE')), (pg_temp.id('ed_ct'), 2, pg_temp.cty('PE'));
$q$, 'ranking_entries_uniq_country');
SELECT pg_temp.chk('rankings', 'person edition duplicate rejected [negative]', $q$
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind) VALUES (pg_temp.id('ed_px'), pg_temp.id('meth'), 'zzt-px', 'PX', 'PX', 'person');
  INSERT INTO public.ranking_entries (edition_id, position, person_id) VALUES (pg_temp.id('ed_px'), 1, pg_temp.id('p1')), (pg_temp.id('ed_px'), 2, pg_temp.id('p1'));
$q$, 'ranking_entries_uniq_person');
SELECT pg_temp.chk('rankings', 'contribution must equal normalized_value * weight [negative]', $q$
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution)
  VALUES (pg_temp.id('e_acme'), pg_temp.id('ms_acme'), 5000, 1.0, 0.5, 0.7);
$q$, 'ranking_entry_metrics_contribution');
SELECT pg_temp.chk('rankings', 'raw_value must equal the snapshot value [negative]', $q$
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution)
  VALUES (pg_temp.id('e_acme'), pg_temp.id('ms_acme'), 4999, 1.0, 0.5, 0.5);
$q$, 'raw_value must equal');
SELECT pg_temp.chk('rankings', 'snapshot of another participant rejected [negative]', $q$
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution)
  VALUES (pg_temp.id('e_acme'), pg_temp.id('ms_beta'), 3000, 0.6, 0.5, 0.3);
$q$, 'does not match the ranking entry');
SELECT pg_temp.chk('rankings', 'valid metric rows; score is the reproducible sum', $q$
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution, calculation_note) VALUES
    (pg_temp.id('e_acme'), pg_temp.id('ms_acme'), 5000, 1.0, 0.5, 0.50, 'max revenue'),
    (pg_temp.id('e_beta'), pg_temp.id('ms_beta'), 3000, 0.6, 0.5, 0.30, '3000/5000');
  PERFORM pg_temp.assert((SELECT score = 0.5 FROM public.ranking_entries WHERE id = pg_temp.id('e_acme')), 'acme score');
  PERFORM pg_temp.assert((SELECT bool_and(r.score = (SELECT sum(m.contribution) FROM public.ranking_entry_metrics m WHERE m.entry_id = r.id))
                          FROM public.ranking_entries r WHERE r.edition_id = pg_temp.id('ed')), 'reproducible');
$q$);
SELECT pg_temp.chk('rankings', 'typed-in score is ignored (always derived)', $q$
  UPDATE public.ranking_entries SET score = 99 WHERE id = pg_temp.id('e_acme');
  PERFORM pg_temp.assert((SELECT score = 0.5 FROM public.ranking_entries WHERE id = pg_temp.id('e_acme')), 'derived');
$q$);
SELECT pg_temp.chk('rankings', 'duplicate snapshot in one entry rejected [negative]', $q$
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution)
  VALUES (pg_temp.id('e_acme'), pg_temp.id('ms_acme'), 5000, 1.0, 0.1, 0.1);
$q$, 'ranking_entry_metrics_uniq');
SELECT pg_temp.chk('rankings', 'draft -> published directly rejected [negative]', $q$
  UPDATE public.ranking_editions SET state = 'published', cutoff_date = '2026-06-30' WHERE id = pg_temp.id('ed');
$q$, 'transition draft -> published');
SELECT pg_temp.chk('rankings', 'publication without cutoff date rejected [negative]', $q$
  UPDATE public.ranking_editions SET state = 'in_review' WHERE id = pg_temp.id('ed');
  UPDATE public.ranking_editions SET state = 'published' WHERE id = pg_temp.id('ed');
$q$, 'cutoff_date_missing');
SELECT pg_temp.chk('rankings', 'publication without sources for every entry rejected [negative]', $q$
  UPDATE public.ranking_editions SET state = 'in_review', cutoff_date = '2026-06-30' WHERE id = pg_temp.id('ed');
  INSERT INTO public.ranking_entry_sources (entry_id, source_id) VALUES (pg_temp.id('e_acme'), pg_temp.id('s_reg'));
  UPDATE public.ranking_editions SET state = 'published' WHERE id = pg_temp.id('ed');
$q$, 'entry_without_verified_source');
SELECT pg_temp.chk('rankings', 'entry without metric rows blocks publication [negative]', $q$
  UPDATE public.ranking_editions SET state = 'in_review', cutoff_date = '2026-06-30' WHERE id = pg_temp.id('ed');
  INSERT INTO public.ranking_entries (id, edition_id, position, company_id) VALUES (pg_temp.id('e_gamma'), pg_temp.id('ed'), 3, pg_temp.id('gamma'));
  INSERT INTO public.ranking_entry_sources (entry_id, source_id) VALUES (pg_temp.id('e_acme'), pg_temp.id('s_reg')), (pg_temp.id('e_beta'), pg_temp.id('t_fin_a')), (pg_temp.id('e_gamma'), pg_temp.id('s_reg'));
  UPDATE public.ranking_editions SET state = 'published' WHERE id = pg_temp.id('ed');
$q$, 'entry_without_metrics');
SELECT pg_temp.chk('rankings', 'snapshot captured after cutoff rejected [negative]', $q$
  UPDATE public.ranking_editions SET state = 'in_review', cutoff_date = '2026-06-30' WHERE id = pg_temp.id('ed');
  INSERT INTO public.ranking_entries (id, edition_id, position, company_id) VALUES (pg_temp.id('e_gamma'), pg_temp.id('ed'), 3, pg_temp.id('gamma'));
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution) VALUES (pg_temp.id('e_gamma'), pg_temp.id('ms_late'), 100, 0.02, 0.5, 0.01);
$q$, 'after the edition cutoff');
SELECT pg_temp.chk('rankings', 'tier_e source cannot support a ranking entry [negative]', $q$
  INSERT INTO public.ranking_entry_sources (entry_id, source_id) VALUES (pg_temp.id('e_acme'), pg_temp.id('s_e'));
$q$, 'tier_e');
SELECT pg_temp.chk('rankings', 'complete edition publishes', $q$
  UPDATE public.ranking_editions SET state = 'in_review', cutoff_date = '2026-06-30' WHERE id = pg_temp.id('ed');
  INSERT INTO public.ranking_entry_sources (entry_id, source_id) VALUES (pg_temp.id('e_acme'), pg_temp.id('s_reg')), (pg_temp.id('e_beta'), pg_temp.id('t_fin_a'));
  UPDATE public.ranking_editions SET state = 'published' WHERE id = pg_temp.id('ed');
  PERFORM pg_temp.assert((SELECT published_at IS NOT NULL FROM public.ranking_editions WHERE id = pg_temp.id('ed')), 'published');
$q$);
SELECT pg_temp.chk('people', 'person cannot be public without published coverage [negative]', $q$
  UPDATE public.people SET is_public = true WHERE id = pg_temp.id('p1');
$q$, 'becomes public only');
SELECT pg_temp.chk('people', 'person in a partner-only article cannot be public [negative]', $q$
  UPDATE public.people SET is_public = true WHERE id = pg_temp.id('p3');
$q$, 'becomes public only');
SELECT pg_temp.chk('people', 'person becomes public via a published ranking entry', $q$
  INSERT INTO public.ranking_editions (id, methodology_id, slug, title_en, title_es, participant_kind, cutoff_date)
  VALUES (pg_temp.id('ed_p'), pg_temp.id('meth'), 'zzt-leaders', 'Leaders', 'Líderes', 'person', '2026-06-30');
  INSERT INTO public.ranking_entries (id, edition_id, position, person_id) VALUES (pg_temp.id('e_p1'), pg_temp.id('ed_p'), 1, pg_temp.id('p1'));
  INSERT INTO public.ranking_entry_metrics (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution) VALUES (pg_temp.id('e_p1'), pg_temp.id('ms_p1'), 4, 1, 1, 1);
  INSERT INTO public.ranking_entry_sources (entry_id, source_id) VALUES (pg_temp.id('e_p1'), pg_temp.id('s_media_c'));
  UPDATE public.ranking_editions SET state = 'in_review' WHERE id = pg_temp.id('ed_p');
  UPDATE public.ranking_editions SET state = 'published' WHERE id = pg_temp.id('ed_p');
  UPDATE public.people SET is_public = true WHERE id = pg_temp.id('p1');
$q$);
SELECT pg_temp.chk('people', 'person becomes public via a published editorial article', $q$
  INSERT INTO public.article_people (article_id, person_id) VALUES (pg_temp.id('a_topic'), pg_temp.id('p2'));
  UPDATE public.people SET is_public = true WHERE id = pg_temp.id('p2');
$q$);
SELECT pg_temp.chk('rankings', 'published edition is locked without a correction [negative]', $q$
  UPDATE public.ranking_entries SET position = 5 WHERE id = pg_temp.id('e_beta');
$q$, 'locked');
SELECT pg_temp.chk('rankings', 'published metric rows are locked [negative]', $q$
  UPDATE public.ranking_entry_metrics SET calculation_note = 'edited' WHERE entry_id = pg_temp.id('e_beta');
$q$, 'locked');
SELECT pg_temp.chk('rankings', 'published_at of an edition is immutable [negative]', $q$
  UPDATE public.ranking_editions SET published_at = now() - interval '1 day' WHERE id = pg_temp.id('ed');
$q$, 'immutable');
SELECT pg_temp.chk('rankings', 'correction requires an internal reason [negative]', $q$
  INSERT INTO public.ranking_corrections (edition_id, entry_id, internal_reason) VALUES (pg_temp.id('ed'), pg_temp.id('e_beta'), ' ');
$q$, 'internal_reason');
SELECT pg_temp.chk('rankings', 'recorded correction (snapshot, optional public note) unlocks the edit', $q$
  INSERT INTO public.ranking_corrections (id, edition_id, entry_id, internal_reason, public_note)
  VALUES (pg_temp.id('rc1'), pg_temp.id('ed'), pg_temp.id('e_beta'), 'Revenue figure restated by auditor', 'Beta revenue updated after restatement.');
  UPDATE public.ranking_entry_metrics SET calculation_note = 'restated' WHERE entry_id = pg_temp.id('e_beta');
  PERFORM pg_temp.assert((SELECT jsonb_array_length(previous_snapshot->'entries') = 2 AND jsonb_array_length(previous_snapshot->'metrics') = 2
                          FROM public.ranking_corrections WHERE id = pg_temp.id('rc1')), 'snapshot');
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
