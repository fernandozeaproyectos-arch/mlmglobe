# Continuous news publication

The newsroom runs every 30 minutes, all days, indefinitely. The existing cron expression `*/30 * * * *` has no end date. This change removes the inherited 12-attempt daily AI credit cutoff: it can no longer stop the whole newsroom after rejected leads. A cycle still creates at most two canonical drafts, bounded to five full-source candidates per pass, without AI. Only created canonical drafts count towards the short per-cycle limit.

Technical failures can retry after one hour, at most three attempts per signal per rolling 24 hours. They no longer exclude a lead forever. Editorial/RSS-rule holds stay held; freshness, verified sources, sensitive-topic restrictions, source pauses and duplicate checks still apply. A retry never republishes an existing linked article.

The application records completed/failed/skipped cycles. Database/query errors are recorded as failures rather than masquerading as an empty news queue. Monitoring displays the last completed cycle and latest EN news. It flags 90 minutes without a completed cycle, 24 hours without published news, or no calendar-day publication after 18:00 America/Bogota.

`20261102000100_newsroom_watchdog.sql` adds an hourly recovery task, with no end date. If the main RSS cron remains active but a cycle has not completed for 90 minutes, it sends an authenticated recovery request using the existing Vault token. From 18:00 Bogota, it also dispatches an extra hourly attempt when there has been no EN publication that calendar day. A disabled/missing main cron is respected; the watchdog never re-enables it. The engine lease and publication safeguards apply to recovery requests too.

Deploy the application and apply the watchdog migration to the connected Supabase project after the original half-hour schedule migration. Check cron jobs, application heartbeats and actual article publication separately: a pg_net request queued successfully is not proof that a story was published. Both migrations were applied to the connected live database on November 3. The active jobs are `mlmglobe-rss-news` (`*/30 * * * *`) and `mlmglobe-news-watchdog` (`15 * * * *`); the dispatcher uses the existing authenticated application backend, whose scheduled run published a new story in EN/ES/PT.

No scheduler can guarantee a verified news article every day if sources provide no usable new facts or the hosting/database is unavailable. The system will continue checking and flag the gap; it will not invent news, disguise old articles as new, duplicate published stories or bypass editorial rules to fill a daily quota.

## Failure recovery repair (November 9, Bogota)

The incident reported by the owner is no web news after November 3. Its live cause has not been confirmed: this environment's outbound proxy rejects both the production web/Supabase connections and GitHub API with HTTP 403; it has no production service-role/database/deployment credential. Historical November 3 activation above is not evidence of current scheduler health. These changes are prepared locally, not applied to the live database.

The repair addresses verified code failure paths:

- A feed with three transient failures was permanently excluded. Active, verified RSS feeds now get another attempt after six hours for timeouts, network failures, HTTP 408/425/429/5xx. Authentication, paywall, anti-bot/403, source pauses and automation exclusions remain enforced.
- Direct writes to `next_due_at` were overwritten by the source normalization trigger. RSS polling eligibility now uses its last actual run; least-recently-attempted sources run first.
- A discovery query failure stopped processing the existing article queue. One lease now spans discovery and publication; discovery, drafting passes and recovery stages report errors independently.
- Failed primary-page retrievals could consume the first five candidate slots every cycle. Per-signal retrieval attempts now have a six-hour cooldown and private event history so later stories advance. History queries are scoped to the current candidates.
- Photo providers and Instagram preparation ran within the editorial cycle, and photo search preceded web publication. They now run in an independently leased ten-minute media worker. It handles one article photo per pass, then prepares Instagram packages. Instagram still cannot post a generic/empty cover.
- The watchdog now retries after six hours without actual publication, including when requests complete successfully, and records missing or paused main schedules instead of silently returning. It respects intentional pauses.

### Apply and verify

1. Deploy the application, including `/api/public/news-media/tick`, to the existing authenticated backend used by `private.dispatch_rss_news_tick()`.
2. Apply `supabase/migrations/20261110000100_newsroom_failure_recovery.sql`. This adds the separate media lease/job and replaces RSS eligibility and watchdog policy; it preserves the existing main and watchdog schedules and Vault credential.
3. Run `supabase/operations/start-newsroom.sql` in the connected SQL console to activate the three named schedules and dispatch an immediate cycle, then inspect actual runtime state with the queries below. A successful queued HTTP request or a completed cycle alone is not proof of article publication.
4. Run one authenticated news cycle using the existing configured cron connection; check its response and new `AUTO_PUBLISHED` / `AUTO_PUBLISH` events. Verify the new article's public URL. Repeat a cycle and confirm no duplicate article.
5. Verify the media job creates a real article photo and distinct Instagram feed/Story designs. Keep Instagram scheduling independent of web publication.

```sql
SELECT jobname, schedule, active FROM cron.job
WHERE jobname IN ('mlmglobe-rss-news','mlmglobe-news-watchdog','mlmglobe-news-media');

SELECT j.jobname, r.status, r.start_time, r.end_time, r.return_message
FROM cron.job_run_details r JOIN cron.job j USING (jobid)
WHERE j.jobname LIKE 'mlmglobe-%' ORDER BY r.start_time DESC LIMIT 30;

-- Do not select request headers or decrypted Vault values.
SELECT id, status_code, timed_out, created FROM net._http_response
ORDER BY created DESC LIMIT 20;

SELECT event_type, occurred_at, details FROM public.editorial_events
WHERE event_type IN ('NEWS_CYCLE_FAILED','NEWS_CYCLE_COMPLETED','NEWS_SCHEDULER_STOPPED',
  'NEWS_PUBLICATION_GAP','NEWS_WATCHDOG_DISPATCH','AUTO_SOURCE_FAILED','AUTO_PUBLISHED')
ORDER BY occurred_at DESC LIMIT 40;

SELECT title, article_language, slug, published_at FROM public.articles
WHERE state = 'published' AND format = 'news'
ORDER BY published_at DESC NULLS LAST LIMIT 12;
```

### Local regression checks

`vitest run src/lib/engine src/lib/social` covers recovery after discovery/drafting failures, lease release, retry cooldowns, queue progress, and Instagram photo requirements. `tsc --noEmit` and `npm run build` check types and the new scheduled route. `supabase/tests/newsroom_failure_recovery.mjs` runs the migration in an isolated PGlite PostgreSQL fixture and checks RSS eligibility, transient retry/cooldown, source exclusions, active runs, media lease ownership, grants and watchdog publication gaps. This fixture stubs cron/network services; live Vault, cron and HTTP behavior must still be verified on the connected deployment.

The activation script reflects the owner's explicit November 9 request to start immediately and continue indefinitely: it enables the three named cron jobs, without changing source pauses or editorial checks, and dispatches one immediate authenticated news request using Vault. It can be run again without duplicate jobs. It does not backdate articles or prove that the dispatched request produced a published article. The environment access proposal is not saved: the configuration service returned `draft_not_editable` when asked to add the production destinations and a Supabase management credential requirement.

## Original source covers (November 10)

The owner requires each news article's actual source cover. This supersedes temporary category covers and Commons/Openverse illustrative photos in the automatic newsroom. `source-photo.server.ts` now retrieves the exact verified source article's cover; it records the original URL, source page, publication credit and SHA-256 with `rights_status = editorial_source`. This status records the owner's instruction for attributed editorial use and does not claim ownership, an open license or confirmed press permissions. Other unconfirmed assets remain blocked.

Apply `supabase/migrations/20261110000200_original_source_covers.sql` in the connected SQL editor and publish the matching `work` application version. Then run `SELECT private.dispatch_rss_news_tick();`. The ordinary half-hour news cycle also repairs up to two existing generic/illustrative covers from their exact originating sources, including translations, without changing published content, URLs or publication dates. It does not depend on the previously missing media cron. Failed repairs remain visible as `SOURCE_PHOTO_FAILED` and retry after one hour; successful replacements record `SOURCE_PHOTO_ASSIGNED`. When a new source photo cannot be retrieved/validated, that story waits and the engine proceeds to other candidates; it never substitutes an invented cover. Supabase SQL fixture: `supabase/tests/original_source_covers.mjs`.

## Flexible source briefs (November 10)

`rss-rules-v4` removes the fixed headline-verb requirement for low-risk source briefs and allows ordinary acquisition coverage when source evidence and sensitive-topic checks pass. Known company subjects, sufficient source detail, short attributed quotations, freshness, exact-source photographs and duplication checks still apply; future/conditional headlines are not rewritten as completed events. The writer change re-evaluates older writer-version holds while preserving their audit records. It uses zero model calls or paid translation. The monitor response now includes `newsroom_version: source-covers-flexible-v1` and always reports whether its `source_photos` stage ran or was skipped for time budget. Deployment and the original-source-cover migration remain separate from local validation.

## Whole-archive repair and Instagram restart (November 10)

The original 100-row/English-only cover scan has been replaced by stable pagination over every published/corrected news language. Existing unknown raster covers are audited for flat/linear backgrounds once per file revision; unsupported/unreadable legacy covers remain due for exact-source replacement. Untouched older articles precede retried failures. Verified primary citations support articles without watch signals. The counter includes both unrepaired and unaudited covers; the worker does not claim completion while either remains. Already-correct real photos, article URLs, content and publication dates are preserved.

The two-minute media task processes up to twenty families within a time budget and checks less often after completion; the ordinary news cycle retains a smaller repair pass. `supabase/operations/repair-covers-and-instagram.sql` bundles the three repeatable migrations and owner-authorized restart in one SQL operation. The known remaining deployment prerequisite is production database execution; this Codex environment still has no live database/Meta credential or outbound production access.
