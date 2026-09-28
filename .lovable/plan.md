# Rankings Phase 1 — Global Revenue, SEC EDGAR, Industry Moves, Momentum baseline

Goal: publish only real, traceable revenue data; start collecting real history; no Momentum score yet. Credibility over quantity — if 0 companies qualify, the page says so.

## What gets reused (not duplicated)
- Companies, sources (tiers A–E already exist), articles, signals, topics, the activity log, the existing company profile page, /admin and its roles.
- Existing ranking tables (methodologies, editions, entries, corrections) stay as they are; Global Revenue plugs into methodologies/editions so publishing keeps the existing "draft → published, locked, corrections only" rule.
- Existing hourly job: the SEC sync runs from the same scheduled tick (once a day, not every hour). No new cron.

## What gets built
1. **Company financials** — one row per company per fiscal year: reported revenue and currency kept untouched, separate USD value with FX method/rate/source, source quality, verification status, SEC form/filing date/accession/concept, notes. Missing stays empty, never 0. Growth computed in SQL only for two consecutive, same-currency, same-basis years; otherwise marked non-comparable/unavailable.
2. **SEC EDGAR sync** (free, official data.sec.gov only) — only for tracked companies with an admin-confirmed CIK. Annual forms only (10-K, 10-K/A, 20-F, 20-F/A, 40-F); quarterlies never used as annual. Controlled list of accepted revenue concepts; several plausible concepts or odd units/periods → `needs_review`, never auto-published. Amendments kept as history, latest valid version used. Identifiable User-Agent, well under SEC rate limits, caching, dedup, backoff, errors logged. New data only updates the preview, never the live ranking.
3. **CIK management** — CIK field on companies, editable in admin. I'll suggest CIKs by matching company names against SEC's official company list, but each one needs an admin to confirm before syncing.
4. **Ranking snapshots + methodology versions** — Global Revenue v1.0; each publication writes permanent snapshots (rank, previous rank, change, NEW). Rank is always computed; manual overrides require reason and are logged.
5. **Public pages (EN + ES, EN primary)**:
   - `/en/rankings` hub: Global Revenue, Industry Moves, Momentum "Baseline Data Collection" card (no scores).
   - `/en/rankings/global-revenue`: "MLMGlobe Global Revenue [YEAR]", "X companies with documented [YEAR] revenue data", All documented / SEC filers filter, status labels Verified / Officially Reported / Industry Reported, source and SEC filing links. Mobile shows Rank, Company, Revenue, Growth.
   - `/en/rankings/industry-moves`: published, sourced company events from the last 30 days, newest first, category filters, max 3 per company, deduplicated. Not a ranking.
   - `/en/rankings/methodology`: full reader-facing methodology including both required sentences verbatim.
   - Company profile: financial block only when real data exists (latest revenue, FY, growth, rank, status, source/SEC link).
   - Titles, descriptions, canonical, social tags; no empty pages; search indexing only once a page has real content.
6. **Correction requests** — public form (same privacy-policy gate as the other forms); pending/approved/rejected; never changes data automatically.
7. **Momentum baseline tables** — official accounts (admin-verified), social, search-interest and website-visit snapshots. Manual admin entry only for now; no paid APIs, no invented or backfilled history.
8. **Admin** — new Rankings sub-tabs: Financials, SEC (CIK, latest filing, revenue, growth, last sync, needs_review, errors), Official accounts, Snapshots, Corrections, Global Revenue preview → publish.
9. **Tests** — a new isolated, rolled-back suite covering the 39 listed cases; SEC parsing tested against saved sample responses (no live calls in tests).

## Not changed
News/editorial automation, the FTC–Amway article, other public pages, existing security rules (only new, narrow rules for the new tables), and the 31 companies / 35 domains / 68 sources. No commercial fields that could affect rankings.

## Needed from you
- **A contact email for the SEC User-Agent** (SEC requires one). Until you give it, the SEC sync stays off and everything else still works.
- Confirmation of the suggested CIKs in admin afterwards.
- Private-company revenue: only added from documented sources you or editors enter; I won't fill it in.

## Final report
After building I'll stop and deliver the A–V report you listed, with real numbers (0 where 0).

## Technical details
- Migration: `company_financials`, `ranking_snapshots`, `methodology_versions`, `correction_requests`, `company_official_accounts`, `social_metrics_snapshots`, `search_interest_snapshots`, `digital_metrics_snapshots`, `sec_sync_runs`; `companies.sec_cik`. GRANTs + RLS: anon reads only published/eligible rows via safe views (security_invoker); writes editor/admin; SEC writes via service role; snapshots append-only (existing `tg_append_only`); corrections insert via server function with rate limit.
- Growth, USD, eligibility and ranking in SQL functions; no AI anywhere.
- SEC client in `src/lib/rankings/sec.server.ts` (companyfacts + submissions), pure parsers in `sec.ts` for tests; invoked daily from `monitor.tick`.
- Routes under existing `$lang.$section` structure; `rankings` section gets child routes.
- Tests: `supabase/tests/block10_rankings_test.sql` + vitest for SEC parsing.
