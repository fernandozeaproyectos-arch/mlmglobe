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
