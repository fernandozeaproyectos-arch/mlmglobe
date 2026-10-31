-- Run after 20261031000300. Inspect grants only; never reads or prints a real secret.
BEGIN;
DO $$
BEGIN
  IF has_function_privilege('anon','public.social_read_instagram_credentials()','EXECUTE')
     OR has_function_privilege('authenticated','public.social_read_instagram_credentials()','EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must never read Instagram credentials';
  END IF;
  IF has_function_privilege('anon','public.social_save_instagram_credentials(text,text,text,uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.social_save_instagram_credentials(text,text,text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must never write Instagram credentials directly';
  END IF;
  IF NOT has_function_privilege('service_role','public.social_read_instagram_credentials()','EXECUTE')
     OR NOT has_function_privilege('service_role','public.social_save_instagram_credentials(text,text,text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Server service role requires credential RPC access';
  END IF;
END $$;
ROLLBACK;
