# Company catalog RSS coverage

The half-hour news cycle uses the complete paginated company catalog for relevance,
including companies beyond the original fixed keyword list. A company match does not
verify a source or bypass sensitive-claim review, deduplication or original photographs.

Each cycle discovers feeds for six more companies from the full catalog, including
nonpublic profiles. Verified domains are preferred; otherwise the OFFICIAL_COMPANY
source must pass the existing deterministic homepage identity match. This does not
change company visibility or verification outcomes. Missing URLs, missing RSS and
identity failures are recorded and retried after seven days. A feed must contain a
parseable RSS/Atom entry. Every redirect stays on the same official HTTPS domain;
private DNS addresses, credentials, oversized responses and slow requests are rejected.

Progress persists in the service-only company_feed_discovery table. Existing source
pauses remain intact. Discovery failure does not stop monitoring, photo recovery or
publication. Monitoring handles three sources concurrently within its existing budget.
A failed original-cover lookup rejects that story automatically, retires its unpublished draft and discards its signal with an audit reason. It does not wait in an image queue. New publications also require a real stored article-cover file at the database trigger. Fresh scans can reclassify old unlinked low-relevance entries using the full catalog;
only outside-sector-only holds are reevaluated. Retired articles, duplicates and
substantive editorial holds stay excluded. Instagram retains its two-hour schedule.

Apply 20261114000300_company_feed_coverage.sql and deploy the matching application.
Verify company_coverage in the authenticated response and private discovery records.
The catalog is traversed progressively: this is not a claim that all 1,030 websites
have already been visited or that each has RSS. Verify actual publication separately.

## Photo-backed batches

The owner requests 5–10 actual canonical publications per half-hour run. Three story workers share the existing engine lease, claim at most ten publication slots and may make up to sixty decisions within the cycle deadline. Rejections, translations, duplicates and HTTP success never count as new canonical publications. The response reports target, minimum_target, target_met and the actual published count. A slow photo lookup cannot block the other workers.

WordPress sources read the main RSS feed and up to two additional real feed pages within the existing monitoring budget; failures on a secondary page do not discard the main feed. The authenticated monitor accepts an optional UUID source_id for an owner-requested immediate scan, still using engine_due_items eligibility and the same lease. Anonymous callers cannot force a scan.

On November 14 the existing approved Business For Home source was connected to its public RSS after an HTTP 200 response containing actual feed items. Failures inherited from the old homepage monitor were reset only after that successful feed verification. Other source pauses and credential exclusions remain untouched. The RSS draft slug migration trims after truncation and supplies a safe fallback for non-Latin headlines, retaining every existing article URL.

Homepage identity evidence for a newly found official feed is also stored in company_domains through the service-only registration path; otherwise the existing newsroom hostname guard correctly refuses the new feed. It never overrides a rejected/conflicting domain, publishes a company profile or rewrites company verification attempts. Short catalog names such as QNET are matched as whole names, with generic words still excluded.
