-- 0012 Least-privilege grants and role policies.
-- Roles: admin (all), editor (all editorial/entity/evidence/monitoring/ranking incl. publication; no role or
-- fact-field rule changes), author, reviewer, translator, commercial. Inactive/role-null: own profile only.

-- ---------- Grants -------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
REVOKE INSERT, UPDATE, DELETE ON public.editorial_activity_log, public.article_state_history FROM authenticated;
REVOKE UPDATE, DELETE ON public.article_corrections, public.ranking_corrections, public.watch_checks FROM authenticated;
REVOKE INSERT ON public.profiles FROM authenticated;   -- profiles are created only by ensure_my_profile()

-- Admin-only guard on profile_desks as defence in depth.
CREATE TRIGGER profile_desks_admin_only BEFORE INSERT OR UPDATE OR DELETE ON public.profile_desks
  FOR EACH ROW EXECUTE FUNCTION public.tg_admin_only();

-- ---------- Profiles / desks (no self-reference: role lookup is a definer helper) ----------
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR private.role_in('{admin,editor}'));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR private.role_in('{admin}'))
  WITH CHECK (id = auth.uid() OR private.role_in('{admin}'));   -- role/active guarded by tg_profiles_guard
CREATE POLICY profiles_delete ON public.profiles FOR DELETE TO authenticated USING (private.role_in('{admin}'));

CREATE POLICY desks_select ON public.profile_desks FOR SELECT TO authenticated
  USING (profile_id = auth.uid() OR private.role_in('{admin,editor}'));
CREATE POLICY desks_admin_ins ON public.profile_desks FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin}'));
CREATE POLICY desks_admin_upd ON public.profile_desks FOR UPDATE TO authenticated
  USING (private.role_in('{admin}')) WITH CHECK (private.role_in('{admin}'));
CREATE POLICY desks_admin_del ON public.profile_desks FOR DELETE TO authenticated USING (private.role_in('{admin}'));

-- ---------- Generic role policies -----------------------------------------------------------
DO $mig$
DECLARE r record;
BEGIN
  -- (table, read roles, write roles)
  FOR r IN SELECT * FROM (VALUES
    ('countries',              '{admin,editor,reviewer,author,translator,commercial}', '{admin}'),
    ('companies',              '{admin,editor,reviewer,author}',                       '{admin,editor}'),
    ('people',                 '{admin,editor,reviewer,author}',                       '{admin,editor}'),
    ('company_people',         '{admin,editor,reviewer,author}',                       '{admin,editor}'),
    ('company_markets',        '{admin,editor,reviewer,author}',                       '{admin,editor}'),
    ('company_fact_fields',    '{admin,editor,reviewer,author}',                       '{admin}'),
    ('authors',                '{admin,editor,reviewer,author,translator,commercial}', '{admin,editor}'),
    ('topics',                 '{admin,editor,reviewer,author,translator,commercial}', '{admin,editor}'),
    ('glossary_terms',         '{admin,editor,reviewer,author,translator}',            '{admin,editor}'),
    ('editorial_settings',     '{admin,editor}',                                       '{admin,editor}'),
    ('watchlist_items',        '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('metric_definitions',     '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('metric_snapshots',       '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('ranking_methodologies',  '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('ranking_editions',       '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('ranking_entries',        '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('ranking_entry_sources',  '{admin,editor,reviewer}',                              '{admin,editor}'),
    ('ranking_entry_metrics',  '{admin,editor,reviewer}',                              '{admin,editor}')
  ) v(t, rd, wr) LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.role_in(%L))', r.t||'_read', r.t, r.rd);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (private.role_in(%L))', r.t||'_ins', r.t, r.wr);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (private.role_in(%L)) WITH CHECK (private.role_in(%L))', r.t||'_upd', r.t, r.wr, r.wr);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.role_in(%L))', r.t||'_del', r.t, r.wr);
  END LOOP;
  -- Evidence and domain verification: reviewers write, editors/admins also delete.
  FOR r IN SELECT * FROM (VALUES ('company_domains'), ('company_fact_values'), ('company_fact_sources')) v(t) LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.role_in(%L))', r.t||'_read', r.t, '{admin,editor,reviewer,author}');
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (private.role_in(%L))', r.t||'_ins', r.t, '{admin,editor,reviewer}');
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (private.role_in(%L)) WITH CHECK (private.role_in(%L))', r.t||'_upd', r.t, '{admin,editor,reviewer}', '{admin,editor,reviewer}');
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.role_in(%L))', r.t||'_del', r.t, '{admin,editor}');
  END LOOP;
END $mig$;

-- ---------- Sources ---------------------------------------------------------------------------
CREATE POLICY sources_read ON public.sources FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer,author,translator}'));
CREATE POLICY sources_ins ON public.sources FOR INSERT TO authenticated
  WITH CHECK (private.role_in('{admin,editor,reviewer}')
           OR (private.role_in('{author}') AND verification_status = 'unverified' AND verified_by IS NULL));
CREATE POLICY sources_upd ON public.sources FOR UPDATE TO authenticated
  USING (private.role_in('{admin,editor,reviewer}')) WITH CHECK (private.role_in('{admin,editor,reviewer}'));
CREATE POLICY sources_del ON public.sources FOR DELETE TO authenticated USING (private.role_in('{admin,editor}'));

-- ---------- Media ------------------------------------------------------------------------------
CREATE POLICY media_read ON public.media_assets FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer,author,translator}')
      OR (private.role_in('{commercial}') AND created_by = auth.uid()));
CREATE POLICY media_ins ON public.media_assets FOR INSERT TO authenticated
  WITH CHECK (private.role_in('{admin,editor,author,commercial}'));
CREATE POLICY media_upd ON public.media_assets FOR UPDATE TO authenticated
  USING (private.role_in('{admin,editor}') OR (private.role_in('{author,commercial}') AND created_by = auth.uid()))
  WITH CHECK (private.role_in('{admin,editor}') OR (private.role_in('{author,commercial}') AND created_by = auth.uid()));
CREATE POLICY media_del ON public.media_assets FOR DELETE TO authenticated USING (private.role_in('{admin,editor}'));

-- ---------- Articles ---------------------------------------------------------------------------
CREATE POLICY articles_read ON public.articles FOR SELECT TO authenticated
  USING (private.article_row_readable(nature, state, author_id, created_by));
CREATE POLICY articles_ins ON public.articles FOR INSERT TO authenticated
  WITH CHECK (private.article_row_editable(nature, state, author_id, created_by));
CREATE POLICY articles_upd ON public.articles FOR UPDATE TO authenticated
  USING (private.article_row_editable(nature, state, author_id, created_by))
  WITH CHECK (private.article_row_editable(nature, state, author_id, created_by));
CREATE POLICY articles_del ON public.articles FOR DELETE TO authenticated
  USING (private.role_in('{admin,editor}') OR (state = 'draft' AND private.article_row_editable(nature, state, author_id, created_by)));

-- Junctions: readable with the article; writable when the article is editable.
-- Commercial may only manage topics on its own partner drafts.
DO $mig$
DECLARE t text; c text;
BEGIN
  FOREACH t IN ARRAY ARRAY['article_companies','article_people','article_countries','article_sources','article_topics'] LOOP
    c := CASE WHEN t = 'article_topics' THEN 'true' ELSE 'NOT private.role_in(''{commercial}'')' END;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.can_read_article(article_id))', t||'_read', t);
    EXECUTE format('CREATE POLICY %1$I ON public.%2$I FOR INSERT TO authenticated WITH CHECK (private.can_edit_article(article_id) AND %3$s)', t||'_ins', t, c);
    EXECUTE format('CREATE POLICY %1$I ON public.%2$I FOR UPDATE TO authenticated USING (private.can_edit_article(article_id) AND %3$s) WITH CHECK (private.can_edit_article(article_id) AND %3$s)', t||'_upd', t, c);
    EXECUTE format('CREATE POLICY %1$I ON public.%2$I FOR DELETE TO authenticated USING (private.can_edit_article(article_id) AND %3$s)', t||'_del', t, c);
  END LOOP;
END $mig$;

CREATE POLICY responses_read ON public.article_responses FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer}') OR (private.role_in('{author}') AND private.can_read_article(article_id)));
CREATE POLICY responses_ins ON public.article_responses FOR INSERT TO authenticated
  WITH CHECK (private.role_in('{admin,editor,reviewer}') OR (private.role_in('{author}') AND private.can_edit_article(article_id)));
CREATE POLICY responses_upd ON public.article_responses FOR UPDATE TO authenticated
  USING (private.role_in('{admin,editor,reviewer}') OR (private.role_in('{author}') AND private.can_edit_article(article_id)))
  WITH CHECK (private.role_in('{admin,editor,reviewer}') OR (private.role_in('{author}') AND private.can_edit_article(article_id)));
CREATE POLICY responses_del ON public.article_responses FOR DELETE TO authenticated USING (private.role_in('{admin,editor}'));

CREATE POLICY translations_read ON public.translations FOR SELECT TO authenticated
  USING (private.can_read_article(source_article_id) OR private.can_read_article(target_article_id));
CREATE POLICY translations_ins ON public.translations FOR INSERT TO authenticated
  WITH CHECK (private.role_in('{admin,editor}')
           OR (private.role_in('{translator}') AND private.can_edit_article(target_article_id)
               AND private.can_read_article(source_article_id)));
CREATE POLICY translations_upd ON public.translations FOR UPDATE TO authenticated
  USING (private.role_in('{admin,editor}')) WITH CHECK (private.role_in('{admin,editor}'));
CREATE POLICY translations_del ON public.translations FOR DELETE TO authenticated USING (private.role_in('{admin,editor}'));

CREATE POLICY corrections_read ON public.article_corrections FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer}'));
CREATE POLICY corrections_ins ON public.article_corrections FOR INSERT TO authenticated
  WITH CHECK (private.role_in('{admin,editor}'));
CREATE POLICY history_read ON public.article_state_history FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer}') OR private.can_read_article(article_id));
CREATE POLICY activity_read ON public.editorial_activity_log FOR SELECT TO authenticated
  USING (private.role_in('{admin}'));

-- ---------- Monitoring ------------------------------------------------------------------------
CREATE POLICY checks_read ON public.watch_checks FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'));
CREATE POLICY checks_ins ON public.watch_checks FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'));
CREATE POLICY signals_read ON public.watch_signals FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer}')
      OR (private.role_in('{author}') AND assigned_desk = ANY (private.my_desks())));
CREATE POLICY signals_ins ON public.watch_signals FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'));
CREATE POLICY signals_upd ON public.watch_signals FOR UPDATE TO authenticated
  USING (private.role_in('{admin,editor,reviewer}')) WITH CHECK (private.role_in('{admin,editor,reviewer}'));
CREATE POLICY signals_del ON public.watch_signals FOR DELETE TO authenticated USING (private.role_in('{admin,editor}'));

-- ---------- Rankings corrections (append-only) -------------------------------------------------
CREATE POLICY rcorr_read ON public.ranking_corrections FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'));
CREATE POLICY rcorr_ins ON public.ranking_corrections FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'));