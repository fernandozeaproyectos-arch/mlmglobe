<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Editorial engine rules: see `src/lib/engine/AGENTS.md` — why: scoped to that module.
- Public article bylines use ArticleByline and attached public source names, separately from authorship — why: attribution must never be inferred from author labels or linked subjects.
- Company master import: canonical rows live in `companies` (external_id, import_batch_id); raw rows/flags/conflicts in private `company_import_records`, aliases in `company_aliases`, company-level sources in `company_sources` (separate from editorial `sources`) — why: traceable, reversible, private-by-default import without touching articles or rankings.
- Company evidence imports go through service-role-only `import_company_evidence(batch, file, authorizer, sources, facts)` / `rollback_company_evidence(batch)`; logs live in `company_import_batches.counts` (kind evidence_import) and dedupe uses `evidence_url_key` — why: idempotent, reversible imports under the unchanged source rules.
- Editorial batch images: `src/lib/imports/editorial-images.server.ts` (admin-only wrappers in `editorial-import.functions.ts`) downloads Unsplash/Pexels originals with per-hop host checks, size/time caps and magic-byte checks, stores only the private original with `media_assets.processing_status = image_processing_pending`; sizes are made later in the admin browser; publication is blocked until processed and rights confirmed — why: no server image library works on the live runtime.
- Company verification: server-only checker `src/lib/companies/site-check.ts` (deterministic, no AI) + runner `verify.server.ts`; results go to append-only `company_verification_attempts` via service-role-only `record_company_verification(p)`, which never changes is_public — why: auditable, resumable verify-only pipeline reusing the real publication check.
- Company verification C sub-reasons (C_*) are reason codes under outcome C; older history codes are mapped for display by verification_c_subreason(), never rewritten — why: append-only history stays intact. A prior B is never converted to C by import flags; B without a retry date is not re-queued — why: specific technical results stay authoritative.
- Instagram is fully automatic: `socialTick` first runs `autoPrepare` (EN news published in the last 3 days get a package; designed post+Story are drawn server-side by `compose.server.ts` with the pure JavaScript JPEG/PNG/font renderer (no WASM/canvas/AI); only real uploaded feed/Story images are approved, no guessed JPEG paths, approval recorded under the first active admin and logged as auto_approved), preparation continues while publishing is paused/off, errors are recorded in social_post_log and shown in Social; then posts one package per run (including approved failed packages with <3 attempts and no feed ID) with the existing checks (published, link 200, no duplicates, pause after 3 failures) — why: posting must not depend on manual approval.

- Instagram connection updates: admin-only masked form in Social; `credentials.server.ts` reads service-role-only Vault RPCs (environment fallback for legacy deployments). Validate token username and derive publishing `user_id` before saving; never compare a returned app-scoped `id` with the configured publishing ID. Never expose tokens or raw credential errors in responses/logs. Saving a connection preserves posting settings and safety pauses.

- Instagram covers must use the article’s own ready, rights-confirmed photograph: `social/photo.ts` rejects seeded category covers and missing/unsupported sources. No neutral background fallback. Composition uses `social/<package>/photo-v2/`; posting rebuilds legacy designs under the atomic posting claim. Browser media processing saves a JPEG social variant so automatic composition can read uploaded photos. If a photo cannot be rendered, preparation fails visibly and publication is blocked.
