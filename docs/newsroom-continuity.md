# Continuous news publication

The newsroom runs every 30 minutes, all days, indefinitely. The existing cron expression `*/30 * * * *` has no end date. This change removes the inherited 12-attempt daily AI credit cutoff: it can no longer stop the whole newsroom after rejected leads. A cycle still creates at most two canonical drafts, bounded to five full-source candidates per pass, without AI. Only created canonical drafts count towards the short per-cycle limit.

Technical failures can retry after one hour, at most three attempts per signal per rolling 24 hours. They no longer exclude a lead forever. Editorial/RSS-rule holds stay held; freshness, verified sources, sensitive-topic restrictions, source pauses and duplicate checks still apply. A retry never republishes an existing linked article.

The application records completed/failed/skipped cycles. Database/query errors are recorded as failures rather than masquerading as an empty news queue. Monitoring displays the last completed cycle and latest EN news. It flags 90 minutes without a completed cycle, 24 hours without published news, or no calendar-day publication after 18:00 America/Bogota.

`20261102000100_newsroom_watchdog.sql` adds an hourly recovery task, with no end date. If the main RSS cron remains active but a cycle has not completed for 90 minutes, it sends an authenticated recovery request using the existing Vault token. From 18:00 Bogota, it also dispatches an extra hourly attempt when there has been no EN publication that calendar day. A disabled/missing main cron is respected; the watchdog never re-enables it. The engine lease and publication safeguards apply to recovery requests too.

Deploy the application and apply the watchdog migration to the connected Supabase project after the original half-hour schedule migration. Check cron jobs, application heartbeats and actual article publication separately: a pg_net request queued successfully is not proof that a story was published. This environment has no production database/deployment access; the migration has not been applied here.

No scheduler can guarantee a verified news article every day if sources provide no usable new facts or the hosting/database is unavailable. The system will continue checking and flag the gap; it will not invent news, disguise old articles as new, duplicate published stories or bypass editorial rules to fill a daily quota.
