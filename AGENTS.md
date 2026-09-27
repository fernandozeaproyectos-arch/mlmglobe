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
