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
- Editorial engine: monitoring/ingest write only signals via service role in `src/lib/engine/monitor.server.ts` (single-flight lease, bounded batches, 3-failure pause); AI drafts are created as `draft`, then `src/lib/engine/autopublish.server.ts` may publish only when deterministic checks pass and `article_publication_blockers` is empty, otherwise the draft stays for editorial review — why: routine verified stories publish without bottlenecks while every safeguard still gates publication.
- Evidence package: full-source/related-document evidence lives in private `source_evidence` (read: editorial roles; write: server service role after editor/admin check), retrieved deterministically by `src/lib/engine/evidence.server.ts` (depth 1, max 3 first-party docs, 6h cooldown) — why: AI drafts must be grounded in complete official evidence, and new evidence must never trigger generation.
- Draft regeneration: `regenerateDraft` (editor/admin, draft state only) snapshots to `article_revisions` first, makes exactly one AI call with no retry, keeps the slug; evidence packages share budget fairly across documents — why: regeneration must be reversible, cost-bounded and grounded in every official document.
- Automatic routine drafting: `src/lib/engine/autodraft.server.ts` runs after each scheduled tick (engine lease), max 1 attempt/hour and 24/day counted from `AUTO_DRAFT_ATTEMPT` events written before the single AI call; skips page-change alerts, sensitive kinds and tried stories; drafts via service-role-only `engine_auto_create_draft` which links the signal but never verifies sources or triages — why: cost-bounded, duplicate-free drafting while human source verification stays a publication gate.

- Company master import: canonical rows live in `companies` (external_id, import_batch_id); raw rows/flags/conflicts in private `company_import_records`, aliases in `company_aliases`, company-level sources in `company_sources` (separate from editorial `sources`) — why: traceable, reversible, private-by-default import without touching articles or rankings.
- Company evidence imports go through service-role-only `import_company_evidence(batch, file, authorizer, sources, facts)` / `rollback_company_evidence(batch)`; logs live in `company_import_batches.counts` (kind evidence_import) and dedupe uses `evidence_url_key` — why: idempotent, reversible imports under the unchanged source rules.
