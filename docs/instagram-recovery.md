# Instagram recovery — 2026-10-31

## Established cause and evidence limits

The owner supplied the production findings: no new website articles from October 15–30, website downtime starting October 19, automatic Instagram posting remained active with no pause/errors, and a new article appeared October 31. The code selects published EN articles from the last three days. This explains queue starvation; an empty queue is not an Instagram API outage. These production facts were supplied by the owner, not independently queried from this environment.

Separately, repository history confirms that commit `1ea6247` on October 27 unconditionally disabled the server designer by returning `null`. This later change cannot explain the initial October 16 posting stop. The remaining browser-only designer required an admin to keep the panel open, so unattended posts could use just the photo.

## Fix

The designer now uses pure JavaScript JPEG/PNG decoding, OpenType glyph rasterization and JPEG encoding. No canvas, WASM compilation, native binary or AI is required. Roboto Bold and its license are bundled under public/fonts. It creates actual, distinct 1080×1350 feed and 1080×1920 Story JPEGs, uploads both, and approves only successful designs. It uses a rights-confirmed JPEG/PNG variant or private original when available; unsupported/missing photo formats use an owned neutral brand background with the headline and logo. No nonexistent category JPEG path is assumed. Partial uploads are removed on failure.

Preparation continues independently of publishing being switched off, paused or disconnected, and is bounded to three successful preparations per run. Existing posted packages are not remade. Errors previously swallowed are recorded in social_post_log and visible in Social. Connection status now checks the actual account/token with Meta rather than merely checking that environment variable names exist. Failed approved packages with fewer than three attempts and no feed ID are eligible for bounded retries; the existing pause after three errors stays intact. Containers must finish processing before publication is attempted.

The existing publishing schedule, auto_post switch, freshness window, English selection and news publication checks are preserved. No new scheduler is added: the owner's findings establish that it was functioning. Restoring news supply remains necessary; this fix does not fabricate articles or publish stale news to fill the queue.

## Deployment and live verification

Deploy the application and bundled public fonts to the existing Lovable production project. No database migration is needed. With a recent EN news article available, the existing monitor/social cycles should prepare its designed package and the next existing Instagram slot should publish it. Inspect Social's recent activity and any connection error. Verify both the real Instagram post and Story; automated test requests use a mocked Meta API and are not evidence of a successful production post.

This environment has no production Instagram or Lovable administrative credential. It cannot verify the live token, deploy to Lovable or claim that a real Instagram post has succeeded. No production posting was performed during tests.

## November 10: durable recovery and cover dependencies

The owner reports another five-day interruption. The precise live Meta response is not available to this executor, so credential validity and a successful restart are not yet established. Confirmed code failure paths were a three-day article window, permanent exclusion after three attempts, a global pause after ordinary transient errors, no recovery of interrupted `posting` rows, and deletion of attempted packages on cover changes.

The fix uses a paginated fourteen-day recovery window, per-package scheduled backoff, credential-validated recovery after automatic pauses, stale-claim recovery, durable Instagram feed-container IDs and account-media reconciliation before retry. Posted feed IDs remain protected. Image invalidation preserves attempted package identity and container history; older containers for a changed cover are not reused. Preparation failures cool down for an hour so unavailable photos do not starve the rest of the queue. The automatic connection pause remains for authentication errors, which require a valid saved connection. No token is returned by the status/activation queries.

Deploy the matching application on the branch served by the authenticated backend, then execute `supabase/operations/repair-covers-and-instagram.sql` once in Lovable Cloud SQL editor. It includes the required repeatable DDL, enables a two-minute whole-archive media repair and a thirty-minute Instagram queue, resumes automatic posting under the owner's instruction, and dispatches both immediately. Each social run posts at most one feed package with its Story. A returned request ID is not a published post: the `/social/tick` response must report the real feed ID, and successful cover repair must report its remaining count. No Lovable conversation/model call is needed.
