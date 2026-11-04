# RSS newsroom without AI

The scheduled, manual and regeneration paths use `rss-rules-v3`. No model key, AI gateway or translation service is called. Previously published articles are preserved.

The existing RSS/Atom monitor, full-source retrieval, author, source verification, freshness, duplicate, relevance, cover and publication rules remain in place. Scheduled checks still use bounded batches, source pauses, three-failure stops and a single-flight lease. The editorial limit is **two created canonical drafts per 25-minute cycle**, with no daily credit cutoff or end date. Failed technical attempts can retry after one hour, at most three per signal per rolling 24 hours. Editorial holds remain held. A half-hour check is not a publication quota.

`rss-writer.ts` extracts affirmative, complete, supported clauses into a private structured fact sheet. It requires a specific event consistent with the discovery headline and at least two facts. It handles appointments, partnerships, launches/launch announcements, market entry, expansion, acquisition and hosted/scheduled events, plus supported date, purpose, workforce and geographic details. It can also read the documented native ES/PT clause patterns. It deliberately does not attempt arbitrary natural-language understanding: unsupported syntax, missing information, ambiguous modality and unrecognized events are sent to editorial review. Financial, sensitive and legal stories retain their existing restrictions.

`editorial-lexicon.ts` and `detail-lexicon.ts` contain complete constructions across EN/ES/PT, 12 attribution constructions and 26 explicit place equivalents. Variations are stable for each URL/language. They change grammatical structure without converting a planned event into a completed one, inventing claims or replacing verbs with stronger synonyms. Source claims about a partnership purpose or product inspiration use short, explicitly attributed original-language quotations. Official names and job titles are retained. English is never saved as an untranslated ES/PT body. Legacy drafts without a structured fact sheet keep missing translations pending.

Version 3 raises the available fact capacity from six to twelve and adds `rss-details.ts` for company background, an appointee's prior role and announced responsibilities, event attendance/location/duration and product counts. Source-backed recognition coverage can explain the scope of the seal, internal and external testing, manufacturing arrangements and specifically attributed executive statements. Each detail retains its exact source evidence and has native EN/ES/PT constructions. Related scope/count facts form one paragraph; longer articles use subheadings and avoid repeated attribution around already-attributed statements. Length follows available evidence, with no artificial word quota or generic filler. Logs include source words, body words and extracted fact counts for monitoring.

Successful automatic drafts log `RSS_WRITER_USAGE` with `ai_calls: 0`, zero tokens/credits and the private fact sheet. Unknown grammar is recorded as `EDITORIAL_REVIEW` and never falls back to AI. Regeneration keeps the existing revision snapshot and slug.

## Activation

1. Merge and deploy the application code to the existing Lovable production project. Git synchronization alone does not prove that the public application has been published.
2. Apply `supabase/migrations/20261031000100_rss_news_half_hour.sql` to the connected Supabase database **after** the zero-AI application is live. This replaces database cron jobs for the monitoring endpoint with one job at `:00` and `:30`. It uses the existing `engine_cron_token` in Vault; no credential is added to source code or the job command.
3. If a separate Lovable or external scheduler already calls this endpoint, leave only one scheduler active. The migration can replace database jobs only.
4. Verify the database job without exposing secrets:

   ```sql
   SELECT jobname, schedule, active FROM cron.job
   WHERE jobname = 'mlmglobe-rss-news';
   ```

5. After a scheduled run, inspect `cron.job_run_details`, the pg_net HTTP response status, monitoring runs and editorial events. Confirm `RSS_WRITER_USAGE`, zero AI usage, the correct languages and all normal publication blockers. A successful cron SQL command only confirms that the HTTP request was queued; it does not prove that the website processed it or published an article.

Live activation was verified on November 3 using the existing connected database. The application's `project--a2e40999-ca6a-43a3-b7e8-6f82df5bd230.lovable.app` backend accepts the Vault scheduler credential; the public `mlmglobe.lovable.app` monitor endpoint returns HTTP 401, so the schedule must retain the validated backend address. The 21:07 UTC scheduled run returned HTTP 200, used `rss-rules-v2` with zero AI calls, and published the USANA/BiOmega story in EN/ES/PT. Three reviewed backlog stories were also recovered in those languages (12 published articles in total).

Live fix (November 3): the RSS was already running, but strict extraction rejected all new leads. Version 2 adds recognition facts proven by a live source regression. For low-risk full sources outside slot grammar, an attributed English brief may contain at most two short source quotations; no translated English fallback is saved as ES/PT. Source title and publication date metadata participate in the existing evidence checks. Writer-version holds are re-evaluated without erasing their audit history.
