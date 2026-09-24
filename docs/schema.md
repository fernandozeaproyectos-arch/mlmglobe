# MLM Globe — core schema (block 1)

Migrations, applied in this order, work on an empty database:
1. Foundations: enums, helper functions, `profiles`, `profile_desks`, `countries`
2. Country seed (same content as `supabase/seed/countries.v1.sql`, 249 ISO 3166-1 rows)
3. Companies, domains, fact catalogue, sources, fact evidence, reviewer workflow
4. People, authors, media, taxonomy, articles, workflow history
5. Monitoring registry

RLS is enabled on every table and there are no policies yet, so all access is denied by default.
Public URLs use slugs only. No table uses polymorphic type/id links.

## Enums (27)
article_language, company_status, market_status, domain_status, domain_type, person_type,
article_format, article_nature, partner_type, article_state, source_type, source_role, user_role,
figure_basis, source_verification_status, evidence_policy, company_fact_value_type,
company_fact_storage, source_tier, editorial_desk, signal_priority, editorial_risk,
response_status, watch_check_result, watch_kind, watch_cadence, watch_status, signal_status.

## Tables (34)
profiles, profile_desks, countries, companies, company_domains, company_fact_fields,
company_fact_values, company_fact_sources, sources, people, company_people, company_markets,
authors, media_assets, editorial_settings, topics, articles, article_companies, article_people,
article_countries, article_topics, article_sources, article_responses, translations,
glossary_terms, article_corrections, article_state_history, editorial_activity_log,
watchlist_items, watch_checks, watch_signals.

## Key functions
normalize_hostname, normalize_url, is_valid_bcp47, is_safe_html, is_official_hostname,
company_lineage, source_satisfies_policy, company_fact_raw_value (explicit CASE resolver),
company_fact_evidenced_value, company_publication_blockers, article_publication_blockers,
review_confirm_official_source (reviewer-only, idempotent), ensure_my_profile.

## Seeded data
countries (249), company_fact_fields (7 core fields). companies, company_domains and
watchlist_items are intentionally empty (CSV import in block 2C).
