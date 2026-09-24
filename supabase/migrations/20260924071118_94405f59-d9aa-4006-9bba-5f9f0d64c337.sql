-- 0013 Public read API: anon column grants, anon publication policies, security_invoker views.
-- Anonymous access reaches only the columns listed here and only rows passing publication predicates.

-- ---------- Anon column grants (only what the public views read) ------------------------------
GRANT SELECT (id, article_language, title, slug, dek, body_html, format, nature, partner_type, state, author_id,
              primary_source_id, featured_image_id, published_at) ON public.articles TO anon;
GRANT SELECT (id, display_name, slug, bio_en, bio_es, credentials, public_links) ON public.authors TO anon;
GRANT SELECT (id, slug) ON public.companies TO anon;   -- fact columns are served only through evidence gating
GRANT SELECT (company_id, normalized_domain, domain_type) ON public.company_domains TO anon;
GRANT SELECT (key, label_en, label_es, value_type, storage, display_order) ON public.company_fact_fields TO anon;
GRANT SELECT (id, company_id, field_key, value_jsonb, valid_from, valid_to) ON public.company_fact_values TO anon;
GRANT SELECT (id, company_id, field_key, fact_value_id, source_id) ON public.company_fact_sources TO anon;
GRANT SELECT (id, url, publication_name, source_title, source_type, published_date, source_language, archive_url)
  ON public.sources TO anon;
GRANT SELECT (id, full_name, slug, person_type, biography_en, biography_es, country_id, public_links) ON public.people TO anon;
GRANT SELECT (company_id, person_id, role_title, rank_title, start_date, end_date, source_id) ON public.company_people TO anon;
GRANT SELECT (company_id, country_id, entry_date, exit_date, status, operation_type, source_id) ON public.company_markets TO anon;
GRANT SELECT (id, iso_code, region, name_en, name_es, slug_en, slug_es) ON public.countries TO anon;
GRANT SELECT (id, storage_path, credit, alt_en, alt_es, caption_en, caption_es, width, height, mime_type, variants)
  ON public.media_assets TO anon;
GRANT SELECT (id, name_en, name_es, slug_en, slug_es) ON public.topics TO anon;
GRANT SELECT (article_id, company_id) ON public.article_companies TO anon;
GRANT SELECT (article_id, person_id) ON public.article_people TO anon;
GRANT SELECT (article_id, country_id) ON public.article_countries TO anon;
GRANT SELECT (article_id, topic_id) ON public.article_topics TO anon;
GRANT SELECT (article_id, source_id, role) ON public.article_sources TO anon;
GRANT SELECT (source_article_id, target_article_id) ON public.translations TO anon;
GRANT SELECT (article_id, corrected_at, correction_text) ON public.article_corrections TO anon;
GRANT SELECT (id, term_language, term, slug, definition_html, counterpart_term_id) ON public.glossary_terms TO anon;
GRANT SELECT (id, slug, version, name_en, name_es, description_en, description_es, score_method) ON public.ranking_methodologies TO anon;
GRANT SELECT (id, methodology_id, slug, title_en, title_es, participant_kind, cutoff_date, published_at) ON public.ranking_editions TO anon;
GRANT SELECT (id, edition_id, position, company_id, country_id, person_id, score) ON public.ranking_entries TO anon;
GRANT SELECT (entry_id, metric_snapshot_id, raw_value, normalized_value, weight, contribution, calculation_note)
  ON public.ranking_entry_metrics TO anon;
GRANT SELECT (entry_id, source_id) ON public.ranking_entry_sources TO anon;
GRANT SELECT (id, metric_key, captured_at, figure_basis, methodology_version, source_id) ON public.metric_snapshots TO anon;
GRANT SELECT (metric_key, label_en, label_es, description_en, description_es, unit, favorable_direction) ON public.metric_definitions TO anon;
GRANT SELECT (edition_id, created_at, public_note) ON public.ranking_corrections TO anon;

-- ---------- Anon row policies (explicit publication filters) ---------------------------------
CREATE POLICY anon_articles ON public.articles FOR SELECT TO anon USING (state IN ('published','corrected'));
CREATE POLICY anon_authors ON public.authors FOR SELECT TO anon USING (active AND is_public);
CREATE POLICY anon_companies ON public.companies FOR SELECT TO anon USING (is_public);
CREATE POLICY anon_domains ON public.company_domains FOR SELECT TO anon USING (status = 'verified' AND private.company_public(company_id));
CREATE POLICY anon_fact_fields ON public.company_fact_fields FOR SELECT TO anon USING (active);
CREATE POLICY anon_fact_values ON public.company_fact_values FOR SELECT TO anon USING (private.fact_value_public(id));
CREATE POLICY anon_fact_sources ON public.company_fact_sources FOR SELECT TO anon USING (private.fact_source_public(id));
CREATE POLICY anon_sources ON public.sources FOR SELECT TO anon USING (private.source_public(id));
CREATE POLICY anon_people ON public.people FOR SELECT TO anon USING (private.person_public(id));
CREATE POLICY anon_company_people ON public.company_people FOR SELECT TO anon
  USING (private.company_public(company_id) AND private.person_public(person_id));
CREATE POLICY anon_markets ON public.company_markets FOR SELECT TO anon USING (private.company_public(company_id));
CREATE POLICY anon_countries ON public.countries FOR SELECT TO anon USING (true);
CREATE POLICY anon_media ON public.media_assets FOR SELECT TO anon USING (private.media_public(id));
CREATE POLICY anon_topics ON public.topics FOR SELECT TO anon USING (active AND is_public);
CREATE POLICY anon_art_companies ON public.article_companies FOR SELECT TO anon
  USING (private.article_public(article_id) AND private.company_public(company_id));
CREATE POLICY anon_art_people ON public.article_people FOR SELECT TO anon
  USING (private.article_public(article_id) AND private.person_public(person_id));
CREATE POLICY anon_art_countries ON public.article_countries FOR SELECT TO anon USING (private.article_public(article_id));
CREATE POLICY anon_art_topics ON public.article_topics FOR SELECT TO anon
  USING (private.article_public(article_id) AND private.topic_public(topic_id));
CREATE POLICY anon_art_sources ON public.article_sources FOR SELECT TO anon
  USING (private.article_public(article_id) AND role IN ('primary','attribution'));
CREATE POLICY anon_translations ON public.translations FOR SELECT TO anon
  USING (private.article_public(source_article_id) AND private.article_public(target_article_id));
CREATE POLICY anon_corrections ON public.article_corrections FOR SELECT TO anon USING (private.article_public(article_id));
CREATE POLICY anon_glossary ON public.glossary_terms FOR SELECT TO anon USING (is_public AND workflow_state IN ('published','corrected'));
CREATE POLICY anon_methodologies ON public.ranking_methodologies FOR SELECT TO anon USING (private.methodology_public(id));
CREATE POLICY anon_editions ON public.ranking_editions FOR SELECT TO anon USING (state = 'published');
CREATE POLICY anon_entries ON public.ranking_entries FOR SELECT TO anon USING (private.edition_public(edition_id));
CREATE POLICY anon_entry_metrics ON public.ranking_entry_metrics FOR SELECT TO anon USING (private.entry_public(entry_id));
CREATE POLICY anon_entry_sources ON public.ranking_entry_sources FOR SELECT TO anon USING (private.entry_public(entry_id));
CREATE POLICY anon_snapshots ON public.metric_snapshots FOR SELECT TO anon USING (private.snapshot_public(id));
CREATE POLICY anon_metric_defs ON public.metric_definitions FOR SELECT TO anon USING (private.metric_public(metric_key));
CREATE POLICY anon_rcorr ON public.ranking_corrections FOR SELECT TO anon USING (public_note IS NOT NULL AND private.edition_public(edition_id));

-- ---------- Public views (explicit columns, explicit filters, security_invoker) --------------
CREATE VIEW public.public_editorial_articles WITH (security_invoker = true) AS
SELECT a.article_language, a.slug, a.title, a.dek, a.body_html, a.format,
       au.display_name AS author_name, au.slug AS author_slug,
       a.published_at,
       coalesce((SELECT max(c.corrected_at) FROM public.article_corrections c WHERE c.article_id = a.id), a.published_at) AS updated_at,
       (a.state = 'corrected') AS has_corrections,
       m.storage_path AS image_path, m.width AS image_width, m.height AS image_height, m.credit AS image_credit,
       CASE a.article_language WHEN 'en' THEN m.alt_en ELSE m.alt_es END AS image_alt,
       CASE a.article_language WHEN 'en' THEN m.caption_en ELSE m.caption_es END AS image_caption,
       ps.publication_name AS primary_source_publication, ps.source_title AS primary_source_title,
       ps.url AS primary_source_url, ps.published_date AS primary_source_date
FROM public.articles a
JOIN public.authors au ON au.id = a.author_id AND au.active AND au.is_public
LEFT JOIN public.media_assets m ON m.id = a.featured_image_id
LEFT JOIN public.sources ps ON ps.id = a.primary_source_id
WHERE a.nature = 'editorial' AND a.state IN ('published','corrected');

CREATE VIEW public.public_partner_articles WITH (security_invoker = true) AS
SELECT a.article_language, a.slug, a.title, a.dek, a.body_html, a.format, a.partner_type,
       true AS is_partner_content,
       CASE a.article_language WHEN 'en' THEN 'Partner content' ELSE 'Contenido de socio' END AS partner_disclosure,
       au.display_name AS author_name, au.slug AS author_slug,
       a.published_at,
       coalesce((SELECT max(c.corrected_at) FROM public.article_corrections c WHERE c.article_id = a.id), a.published_at) AS updated_at,
       (a.state = 'corrected') AS has_corrections,
       m.storage_path AS image_path, m.width AS image_width, m.height AS image_height, m.credit AS image_credit,
       CASE a.article_language WHEN 'en' THEN m.alt_en ELSE m.alt_es END AS image_alt,
       ps.publication_name AS primary_source_publication, ps.source_title AS primary_source_title,
       ps.url AS primary_source_url, ps.published_date AS primary_source_date
FROM public.articles a
JOIN public.authors au ON au.id = a.author_id AND au.active AND au.is_public
LEFT JOIN public.media_assets m ON m.id = a.featured_image_id
LEFT JOIN public.sources ps ON ps.id = a.primary_source_id
WHERE a.nature = 'partner' AND a.state IN ('published','corrected');

-- Public citations: primary and attribution roles always, including tier_d primaries (not configurable).
CREATE VIEW public.public_article_sources WITH (security_invoker = true) AS
SELECT a.article_language, a.slug AS article_slug, x.role, (x.role = 'primary') AS is_primary,
       s.publication_name, s.source_title, s.url, s.published_date, s.source_language, s.archive_url
FROM public.article_sources x
JOIN public.articles a ON a.id = x.article_id
JOIN public.sources s ON s.id = x.source_id
WHERE a.state IN ('published','corrected') AND x.role IN ('primary','attribution');

CREATE VIEW public.public_article_corrections WITH (security_invoker = true) AS
SELECT a.article_language, a.slug AS article_slug, c.corrected_at, c.correction_text
FROM public.article_corrections c JOIN public.articles a ON a.id = c.article_id
WHERE a.state IN ('published','corrected');

CREATE VIEW public.public_article_companies WITH (security_invoker = true) AS
SELECT a.article_language, a.slug AS article_slug, c.slug AS company_slug
FROM public.article_companies x JOIN public.articles a ON a.id = x.article_id JOIN public.companies c ON c.id = x.company_id
WHERE a.state IN ('published','corrected') AND c.is_public;

CREATE VIEW public.public_article_people WITH (security_invoker = true) AS
SELECT a.article_language, a.slug AS article_slug, p.slug AS person_slug, p.full_name
FROM public.article_people x JOIN public.articles a ON a.id = x.article_id JOIN public.people p ON p.id = x.person_id
WHERE a.state IN ('published','corrected') AND private.person_public(p.id);

CREATE VIEW public.public_article_countries WITH (security_invoker = true) AS
SELECT a.article_language, a.slug AS article_slug, k.iso_code, k.name_en, k.name_es, k.slug_en, k.slug_es
FROM public.article_countries x JOIN public.articles a ON a.id = x.article_id JOIN public.countries k ON k.id = x.country_id
WHERE a.state IN ('published','corrected');

CREATE VIEW public.public_article_topics WITH (security_invoker = true) AS
SELECT a.article_language, a.slug AS article_slug, t.slug_en, t.slug_es, t.name_en, t.name_es
FROM public.article_topics x JOIN public.articles a ON a.id = x.article_id JOIN public.topics t ON t.id = x.topic_id
WHERE a.state IN ('published','corrected') AND private.topic_public(t.id);

CREATE VIEW public.public_article_translations WITH (security_invoker = true) AS
SELECT s.article_language AS source_language, s.slug AS source_slug, t.article_language AS target_language, t.slug AS target_slug
FROM public.translations x JOIN public.articles s ON s.id = x.source_article_id JOIN public.articles t ON t.id = x.target_article_id
WHERE s.state IN ('published','corrected') AND t.state IN ('published','corrected');

CREATE VIEW public.public_authors WITH (security_invoker = true) AS
SELECT au.slug, au.display_name, au.bio_en, au.bio_es, au.credentials, au.public_links
FROM public.authors au WHERE private.author_public(au.id);

-- Companies: shown once is_public was granted; not re-evaluated against the current catalogue.
-- Every core fact is shown only when its evidence satisfies its evidence_policy (NULL otherwise).
CREATE VIEW public.public_companies WITH (security_invoker = true) AS
SELECT c.slug,
       private.company_fact_public_value(c.id, 'legal_name')  #>> '{}' AS legal_name,
       private.company_fact_public_value(c.id, 'trade_name')  #>> '{}' AS trade_name,
       private.company_fact_public_value(c.id, 'status')      #>> '{}' AS status,
       private.company_fact_public_value(c.id, 'category')    #>> '{}' AS category,
       (private.company_fact_public_value(c.id, 'founded_year') #>> '{}')::integer AS founded_year,
       private.company_fact_public_value(c.id, 'origin_country') #>> '{}' AS origin_country_iso,
       private.company_slug_public((private.company_fact_public_value(c.id, 'parent_company') #>> '{}')::uuid) AS parent_company_slug
FROM public.companies c WHERE c.is_public;

-- Dynamic facts with evidence-policy gating; company-typed values are shown as public slugs, never UUIDs.
CREATE VIEW public.public_company_facts WITH (security_invoker = true) AS
SELECT c.slug AS company_slug, f.key AS field_key, f.label_en, f.label_es, f.value_type, f.display_order,
       CASE WHEN f.value_type = 'company' THEN to_jsonb(private.company_slug_public((v.value_jsonb #>> '{}')::uuid))
            ELSE v.value_jsonb END AS value,
       v.valid_from, v.valid_to
FROM public.company_fact_values v
JOIN public.companies c ON c.id = v.company_id
JOIN public.company_fact_fields f ON f.key = v.field_key
WHERE f.storage = 'dynamic' AND c.is_public AND private.fact_value_public(v.id);

-- Evidence metadata for each displayed fact. Only company_fact_sources rows that satisfy the policy;
-- domain reviews (company_domains) are never presented as fact evidence.
CREATE VIEW public.public_company_fact_evidence WITH (security_invoker = true) AS
SELECT c.slug AS company_slug, cfs.field_key, s.publication_name, s.source_title, s.url, s.source_type,
       s.published_date, s.archive_url
FROM public.company_fact_sources cfs
JOIN public.companies c ON c.id = cfs.company_id
JOIN public.sources s ON s.id = cfs.source_id
WHERE c.is_public AND private.fact_source_public(cfs.id);

CREATE VIEW public.public_company_domains WITH (security_invoker = true) AS
SELECT c.slug AS company_slug, d.normalized_domain, d.domain_type
FROM public.company_domains d JOIN public.companies c ON c.id = d.company_id
WHERE d.status = 'verified' AND c.is_public;

CREATE VIEW public.public_company_markets WITH (security_invoker = true) AS
SELECT c.slug AS company_slug, k.iso_code, k.name_en, k.name_es, m.status, m.entry_date, m.exit_date, m.operation_type,
       s.publication_name AS source_publication, s.source_title, s.url AS source_url, s.published_date AS source_date
FROM public.company_markets m
JOIN public.companies c ON c.id = m.company_id
JOIN public.countries k ON k.id = m.country_id
JOIN public.sources s ON s.id = m.source_id
WHERE c.is_public;

-- People: eligibility re-evaluated at query time (retired article / archived ranking removes the person).
CREATE VIEW public.public_people WITH (security_invoker = true) AS
SELECT p.slug, p.full_name, p.person_type, p.biography_en, p.biography_es, k.iso_code AS country_iso, p.public_links
FROM public.people p LEFT JOIN public.countries k ON k.id = p.country_id
WHERE private.person_public(p.id);

CREATE VIEW public.public_company_people WITH (security_invoker = true) AS
SELECT c.slug AS company_slug, p.slug AS person_slug, p.full_name, cp.role_title, cp.rank_title, cp.start_date, cp.end_date,
       s.publication_name AS source_publication, s.source_title, s.url AS source_url, s.published_date AS source_date
FROM public.company_people cp
JOIN public.companies c ON c.id = cp.company_id
JOIN public.people p ON p.id = cp.person_id
JOIN public.sources s ON s.id = cp.source_id
WHERE c.is_public AND private.person_public(p.id);

CREATE VIEW public.public_topics WITH (security_invoker = true) AS
SELECT t.slug_en, t.slug_es, t.name_en, t.name_es FROM public.topics t WHERE t.active AND t.is_public;

CREATE VIEW public.public_countries WITH (security_invoker = true) AS
SELECT k.iso_code, k.region, k.name_en, k.name_es, k.slug_en, k.slug_es FROM public.countries k;

CREATE VIEW public.public_glossary_terms WITH (security_invoker = true) AS
SELECT g.term_language, g.term, g.slug, g.definition_html,
       cg.term_language AS counterpart_language, cg.slug AS counterpart_slug
FROM public.glossary_terms g
LEFT JOIN public.glossary_terms cg ON cg.id = g.counterpart_term_id AND private.glossary_public(cg.id)
WHERE private.glossary_public(g.id);

CREATE VIEW public.public_rankings WITH (security_invoker = true) AS
SELECT e.slug, e.title_en, e.title_es, e.participant_kind, e.cutoff_date, e.published_at,
       m.slug AS methodology_slug, m.version AS methodology_version, m.name_en AS methodology_name_en,
       m.name_es AS methodology_name_es, m.description_en AS methodology_description_en,
       m.description_es AS methodology_description_es, m.score_method
FROM public.ranking_editions e JOIN public.ranking_methodologies m ON m.id = e.methodology_id
WHERE e.state = 'published';

CREATE VIEW public.public_ranking_entries WITH (security_invoker = true) AS
SELECT e.slug AS edition_slug, r.position, r.score,
       c.slug AS company_slug, k.iso_code AS country_iso, p.slug AS person_slug
FROM public.ranking_entries r
JOIN public.ranking_editions e ON e.id = r.edition_id
LEFT JOIN public.companies c ON c.id = r.company_id
LEFT JOIN public.countries k ON k.id = r.country_id
LEFT JOIN public.people p ON p.id = r.person_id
WHERE e.state = 'published';

CREATE VIEW public.public_ranking_entry_metrics WITH (security_invoker = true) AS
SELECT e.slug AS edition_slug, r.position, s.metric_key, d.label_en, d.label_es, d.unit, d.favorable_direction,
       em.raw_value, em.normalized_value, em.weight, em.contribution, em.calculation_note,
       s.captured_at, s.figure_basis, s.methodology_version,
       src.publication_name AS source_publication, src.source_title, src.url AS source_url
FROM public.ranking_entry_metrics em
JOIN public.ranking_entries r ON r.id = em.entry_id
JOIN public.ranking_editions e ON e.id = r.edition_id
JOIN public.metric_snapshots s ON s.id = em.metric_snapshot_id
JOIN public.metric_definitions d ON d.metric_key = s.metric_key
JOIN public.sources src ON src.id = s.source_id
WHERE e.state = 'published';

CREATE VIEW public.public_ranking_corrections WITH (security_invoker = true) AS
SELECT e.slug AS edition_slug, rc.created_at, rc.public_note
FROM public.ranking_corrections rc JOIN public.ranking_editions e ON e.id = rc.edition_id
WHERE e.state = 'published' AND rc.public_note IS NOT NULL;

-- Internal: public companies that no longer meet the currently required facts (newsroom regularization).
CREATE VIEW public.internal_companies_needing_regularization WITH (security_invoker = true) AS
SELECT c.id, c.slug, c.legal_name, public.company_publication_blockers(c.id) AS missing_required_facts
FROM public.companies c
WHERE c.is_public AND cardinality(public.company_publication_blockers(c.id)) > 0;

DO $mig$
DECLARE v text;
BEGIN
  FOR v IN SELECT viewname FROM pg_views WHERE schemaname = 'public' AND viewname LIKE 'public\_%' LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', v);
    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated, service_role', v);
  END LOOP;
END $mig$;
REVOKE ALL ON public.internal_companies_needing_regularization FROM PUBLIC, anon;
GRANT SELECT ON public.internal_companies_needing_regularization TO authenticated, service_role;