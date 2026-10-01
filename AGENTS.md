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
- Company master import: canonical rows live in `companies` (external_id, import_batch_id); raw rows/flags/conflicts in private `company_import_records`, aliases in `company_aliases`, company-level sources in `company_sources` (separate from editorial `sources`) — why: traceable, reversible, private-by-default import without touching articles or rankings.
- Company evidence imports go through service-role-only `import_company_evidence(batch, file, authorizer, sources, facts)` / `rollback_company_evidence(batch)`; logs live in `company_import_batches.counts` (kind evidence_import) and dedupe uses `evidence_url_key` — why: idempotent, reversible imports under the unchanged source rules.
- Editorial batch images: `src/lib/imports/editorial-images.server.ts` (admin-only wrappers in `editorial-import.functions.ts`) downloads Unsplash/Pexels files with per-hop host checks, size/time caps and magic-byte checks, makes the same variants as the editor via `@cf-wasm/photon`, dedupes by canonical page URL then `media_assets.content_sha256`, and rollback deletes only batch-created, unreferenced files — why: reuse the single image model with SSRF-safe, reversible imports.
