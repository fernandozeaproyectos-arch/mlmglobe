# Codex → Lovable Cloud

No separate Supabase account or new public SQL endpoint is required. The application already has authenticated server operations that use its existing Cloud database connection.

## One-time environment configuration

In the Codex environment settings (when offered by the desktop client), configure:

- Runtime variable `MLM_OPERATIONS_ORIGIN`: the authenticated backend origin used by `private.dispatch_rss_news_tick()`. The current repository configures `https://project--a2e40999-ca6a-43a3-b7e8-6f82df5bd230.lovable.app`. The public custom domain has previously rejected the cron credential; do not assume it is interchangeable.
- Secret `MLM_OPERATIONS_TOKEN`: the existing `engine_cron_token` used by the database dispatcher. An accepted backend `LOVABLE_CRON_SECRET` also works. Enter the value only through secret settings, never chat, Git, screenshots or a command argument.
- Allowed network hostname: the exact hostname from `MLM_OPERATIONS_ORIGIN`. Preserve existing domain grants.

The module cannot grant network access or obtain a private credential on its own. If this client does not offer running-environment settings, these must be configured by the owner in the environment configuration UI. A source-configuration draft alone does not change this running machine.

## Agent operations after configuration

```sh
node scripts/lovable-operations.mjs news
node scripts/lovable-operations.mjs covers
```

`news` runs discovery and publication. `covers` runs the existing media worker, which also prepares Instagram packages. Neither command publishes an Instagram post directly. These are one-off operations; the already-configured database cron remains responsible for continuous operation while this conversation is closed.

The connector uses the backend's existing authorization, verification, leases and audit logs. It accepts no SQL or arbitrary operation path, never sends a service-role database key, and never follows redirects with the bearer token. A successful HTTP response is not by itself evidence of publication: inspect `publishing.published` and the returned article outcomes. A connection timeout can occur after the server accepted the operation; reconcile its audit results before retrying.

Tests: `node --test scripts/lovable-operations.test.mjs`.
