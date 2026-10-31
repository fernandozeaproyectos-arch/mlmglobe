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
