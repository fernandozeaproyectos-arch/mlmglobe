-- 0018: media storage policies. Originals: private staff only. Variants: staff write; anyone may read only files whose asset is public.
GRANT EXECUTE ON FUNCTION private.role_in(public.user_role[]) TO authenticated;
CREATE POLICY media_orig_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'media-originals' AND private.role_in('{admin,editor,author,commercial}'::public.user_role[]));
CREATE POLICY media_orig_ins ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media-originals' AND private.role_in('{admin,editor,author,commercial}'::public.user_role[]));
CREATE POLICY media_orig_del ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media-originals' AND private.role_in('{admin,editor}'::public.user_role[]));
CREATE POLICY media_var_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'media-variants' AND private.role_in('{admin,editor,author,commercial,reviewer,translator}'::public.user_role[]));
CREATE POLICY media_var_ins ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media-variants' AND private.role_in('{admin,editor,author,commercial}'::public.user_role[]));
CREATE POLICY media_var_del ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media-variants' AND private.role_in('{admin,editor}'::public.user_role[]));