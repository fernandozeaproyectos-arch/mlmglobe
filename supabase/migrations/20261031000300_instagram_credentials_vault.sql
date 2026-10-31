BEGIN;
-- Admin form writes only through the authenticated server handler. No client gets a Vault grant.
-- Two secrets are updated in one transaction. The audit record contains no token or token fragment.
CREATE OR REPLACE FUNCTION public.social_read_instagram_credentials() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; account text;
BEGIN
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name = 'mlmglobe_instagram_token' LIMIT 1;
  SELECT decrypted_secret INTO account FROM vault.decrypted_secrets WHERE name = 'mlmglobe_instagram_account' LIMIT 1;
  IF token IS NULL AND account IS NULL THEN RETURN NULL; END IF;
  IF token IS NULL OR account IS NULL THEN RAISE EXCEPTION 'Saved Instagram connection is incomplete'; END IF;
  RETURN jsonb_build_object('token', token, 'account', account);
END $$;
REVOKE ALL ON FUNCTION public.social_read_instagram_credentials() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.social_read_instagram_credentials() TO service_role;

CREATE OR REPLACE FUNCTION public.social_save_instagram_credentials(p_token text, p_account text, p_username text, p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE secret_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor AND role = 'admin' AND active) THEN
    RAISE EXCEPTION 'Active admin required';
  END IF;
  IF p_token IS NULL OR p_account IS NULL OR p_username IS NULL OR length(p_token) < 20 OR length(p_token) > 4096 OR p_token !~ '^[A-Za-z0-9_.-]+$' OR p_account !~ '^[0-9]+$' OR p_username !~ '^[A-Za-z0-9_.]{1,30}$' THEN
    RAISE EXCEPTION 'Invalid Instagram connection';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('mlmglobe_instagram_connection',0));
  SELECT id INTO secret_id FROM vault.secrets WHERE name = 'mlmglobe_instagram_token' LIMIT 1;
  IF secret_id IS NULL THEN
    PERFORM vault.create_secret(p_token, 'mlmglobe_instagram_token', 'Instagram publishing token');
  ELSE PERFORM vault.update_secret(secret_id, p_token); END IF;
  SELECT id INTO secret_id FROM vault.secrets WHERE name = 'mlmglobe_instagram_account' LIMIT 1;
  IF secret_id IS NULL THEN
    PERFORM vault.create_secret(p_account, 'mlmglobe_instagram_account', 'Instagram professional account');
  ELSE PERFORM vault.update_secret(secret_id, p_account); END IF;
  INSERT INTO public.social_post_log(action,detail) VALUES ('connection_updated',jsonb_build_object('actor_id',p_actor,'username',p_username));
END $$;
REVOKE ALL ON FUNCTION public.social_save_instagram_credentials(text,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.social_save_instagram_credentials(text,text,text,uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
