# Instagram connection form

The previous connection probe compared the returned `id` to the configured publishing account ID. A successful Instagram account lookup can return a distinct app-scoped ID, so that local comparison could incorrectly report a disconnected account. It did not establish token expiry. The probe now accepts a successful account profile lookup and reports its username. It does not assert that a read-only check proves content-publishing permission.

Administrators can replace credentials at `/admin/social` → **Actualizar conexión de Instagram**. The form asks for the expected Instagram username and a masked token, submits to an authenticated server POST, and clears the input immediately. The server validates `GET /me?fields=user_id,username`, compares the expected username, and obtains the professional publishing `user_id` directly from Instagram. Invalid/expired/unreachable tokens or wrong accounts leave the saved connection unchanged. No posting is performed as part of validation.

The new token and account ID are stored in Supabase Vault, atomically, through service-role-only RPCs. The server handler checks the caller is an active administrator and the SQL writer checks that actor again. No token, token fragment, request body or raw database error is recorded in the application audit log or returned to the browser. Graph GET requests use the Authorization header rather than a token in the URL. Only the username and admin actor ID are recorded for the update.

Both scheduled posting and manual posting read the Vault credentials, with the existing environment as the fallback only when no override exists or the additive migration is not installed. Other database errors fail closed. Publishing schedule, automatic-post setting and safety pause are preserved. Saving a token does not automatically retry old posts, clear failure counters, change the account username or publish anything immediately.

## Activation

Apply `supabase/migrations/20261031000300_instagram_credentials_vault.sql` to the connected Supabase project, then publish the application version in Lovable. The read-only status correction works against the previous environment configuration even before the migration. The credential form cannot save until the migration is applied.

The SQL permission check is in `supabase/tests/social_credentials_permissions_test.sql`. It reads privileges only, never stored tokens. This environment has no privileged production Supabase/Lovable access: migration execution, public deployment and use of an actual replacement token have not been performed here. Existing credentials have not been changed during implementation.
