# Prompt 5 — Automated Editorial Engine

Choices you made: the site checks sources itself on a schedule (n8n entry point also ready), and AI drafts are created only when an editor clicks "Generate draft".

## What gets built

1. **Monitoring on the existing 68 sources** (no second source list). Each source gains: last run, last success, last error, items detected. A scheduled job checks sources that are due, a few at a time: RSS/Atom feeds are read directly, and plain web pages are checked for changes. Sources marked paused, needing a subscription or blocking automation are skipped.
2. **Monitoring runs**: each run records start/end, status (queued, running, completed, failed, partially completed), items found, new, duplicates, irrelevant and errors. It includes a lock against two runs at once, capped retries and a batch limit per run, and errors are always recorded.
3. **Detections -> existing signals inbox**: new items are cleaned up (canonical link, title, date, text) and deduplicated by link and by content fingerprint. Repeat items are attached as extra evidence on the same opportunity instead of becoming new stories.
4. **Relevance and entity matching** (rule-based, no AI cost): keyword/topic scoring, then matching against the 31 companies, their domains and countries. Every match is shown as a suggestion. Low scores are marked irrelevant, never deleted.
5. **AI draft (manual button)**: builds an original draft from the stored source text only (title, dek, body, category, market, companies, SEO title/description, slug, language). Instructions forbid invented quotes, figures, names, dates or claimed verification. The draft enters the existing article workflow as `draft` with the source attached. Publishing still needs the existing human approval and every current publication rule.
6. **Editorial queue and review screen** in `/admin`: queue filters (new, relevant, drafted, in review) and a side-by-side view of the source and the draft, with approve, reject or send back actions. This reuses the current article editor and panels.
7. **Audit log**: every automated step and human decision is written to the existing activity log.
8. **Monitoring dashboard** in `/admin`: health per source, recent runs, errors and a "Run now" button for editors and admins.
9. **n8n ingestion endpoint**: a secure entry point that accepts detections with a shared secret, validates the payload, removes duplicates and logs errors. It can never publish.
10. **Tests**: new database tests for the pipeline (no direct publishing, dedup, locks, drafts hidden from public pages, sitemap and feeds, then visible after publish and hidden again after unpublish). The 54/210/126 suites are re-run, and all test data is removed.

## Not changed
Public design, routes, bilingual system, brand, security rules, and the counts of 31 companies, 35 domains and 68 sources. No content is published and no credentials are invented.

## Still needed from you afterwards
The n8n secret (only once you connect n8n), sources that need a login or API key, the live web address and the contact emails.

## Technical details
- Migrations extend `watchlist_items`/`watch_checks`/`watch_signals` (run fields, fingerprint, relevance, entity suggestions, evidence rows) and add a private lease table. RLS and grants follow the existing private-schema helpers.
- Cron calls `/api/public/monitor/tick` via pg_cron, with a secret header check. Ingestion goes to `/api/public/ingest`.
- Drafts use a server function with auth and a role check (editor/admin/writer), the AI Gateway Responses API streamed with `openai/gpt-6-astra`, and 402/403/429 handling shown in the UI.
- New tests go in `supabase/tests/block6_engine_test.sql`.
