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
- Editorial engine: monitoring/ingest write only signals via service role in `src/lib/engine/monitor.server.ts` (single-flight lease, bounded batches, 3-failure pause); AI drafts only create `draft` articles through the user's RLS client — why: automation must never publish.
