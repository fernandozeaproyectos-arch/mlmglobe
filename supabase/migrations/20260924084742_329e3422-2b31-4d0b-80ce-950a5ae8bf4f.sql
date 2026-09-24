-- 0014: close PUBLIC execution on private helpers.
-- Functions created in 0011 received the default PUBLIC EXECUTE grant. Remove it
-- and prevent recurrence; explicit anon/authenticated/service_role grants remain.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated, service_role;