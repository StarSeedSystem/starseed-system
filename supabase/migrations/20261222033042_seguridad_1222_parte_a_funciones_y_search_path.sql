
-- -----------------------------------------------------------------------------
-- A1 · Funciones de trigger y de evento: nadie necesita llamarlas por RPC.
--      Postgres solo comprueba EXECUTE al crear el trigger, no al dispararlo.
-- -----------------------------------------------------------------------------
revoke execute on function public.create_default_dashboard()        from public, anon, authenticated;
revoke execute on function public.group_members_guard_role()        from public, anon, authenticated;
revoke execute on function public.handle_new_user()                 from public, anon, authenticated;
revoke execute on function public.os_memberships_guard_role()       from public, anon, authenticated;
revoke execute on function public.os_profile_access_guard()         from public, anon, authenticated;
revoke execute on function public.page_members_guard_role()         from public, anon, authenticated;
revoke execute on function public.profile_badges_selfaward_guard()  from public, anon, authenticated;
revoke execute on function public.proposals_guard()                 from public, anon, authenticated;
revoke execute on function public.rls_auto_enable()                 from public, anon, authenticated;
revoke execute on function public.touch_aurora_conversation()       from public, anon, authenticated;

-- A1b · OTP: solo la llama /api/auth/otp/verify con service_role.
--       Hoy cualquiera puede gastar los intentos de otra persona y leer el hash.
revoke execute on function public.otp_claim_attempt(p_email text, p_max integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- A2 · Solo para sesiones iniciadas (se quita anon y PUBLIC).
--      Ninguna aparece en políticas que apliquen a anon ni en vistas.
-- -----------------------------------------------------------------------------
revoke execute on function public.account_of_profile(_profile_id uuid)                                   from public, anon;
revoke execute on function public.approve_group_membership(p_group_slug text, p_user_id uuid)            from public, anon;
revoke execute on function public.badge_code_is_self_awardable(p_code text)                              from public, anon;
revoke execute on function public.cafe_apply_proposal(p_post_id uuid)                                    from public, anon;
revoke execute on function public.cafe_create_group(p_name text, p_desc text, p_color text, p_profile_id uuid, p_profile_name text) from public, anon;
revoke execute on function public.cafe_is_order_participant(oid uuid)                                    from public, anon;
revoke execute on function public.cafe_join_group(p_code text, p_profile_id uuid, p_profile_name text)   from public, anon;
revoke execute on function public.check_entity_role(_entity_id uuid, _entity_type text, _account_id uuid, _roles text[]) from public, anon;
revoke execute on function public.entity_owner_account(_entity_id uuid)                                  from public, anon;
revoke execute on function public.es_acl_node_allows(_acl jsonb, _need text)                             from public, anon;
revoke execute on function public.es_can_access_other(_owner_id text)                                    from public, anon;
revoke execute on function public.es_can_write(_owner_kind text, _owner_id text)                         from public, anon;
revoke execute on function public.gov_apply_approved_config(p_proposal_id uuid)                          from public, anon;
revoke execute on function public.gov_author_is_entity_member(p_scope text, p_scope_ref text, p_author uuid) from public, anon;
revoke execute on function public.gov_is_entity_owner(p_ref text)                                        from public, anon;
revoke execute on function public.gov_resolve_proposal(p_id uuid)                                        from public, anon;
revoke execute on function public.gov_resolve_slug(p_ref text)                                           from public, anon;
revoke execute on function public.gov_scope_member_ids(p_scope text, p_ref text)                         from public, anon;
revoke execute on function public.gov_scope_owner(p_scope text, p_scope_ref text)                        from public, anon;
revoke execute on function public.is_dm_member(_thread uuid, _uid uuid)                                  from public, anon;
revoke execute on function public.is_dm_thread_owner(_thread uuid, _uid uuid)                            from public, anon;
revoke execute on function public.is_primary_account_profile(_profile_id uuid)                           from public, anon;
revoke execute on function public.my_entity_role_rank(_entity_id uuid)                                   from public, anon;
revoke execute on function public.my_profile_access_role(_profile_id uuid)                               from public, anon;
revoke execute on function public.osv_can_write(_owner text)                                             from public, anon;
revoke execute on function public.profile_access_allows(_profile_id uuid, _min_role text)                from public, anon;
revoke execute on function public.profiles_of_account(_account uuid)                                     from public, anon;
revoke execute on function public.redeem_code(p_code text)                                               from public, anon;
revoke execute on function public.reject_group_membership(p_group_slug text, p_user_id uuid)             from public, anon;
revoke execute on function public.space_can_edit(_space_id uuid)                                         from public, anon;
revoke execute on function public.toggle_like(p_recipe bigint)                                           from public, anon;

-- Se QUEDAN con anon a propósito (las usan políticas que aplican a visitantes
-- o pantallas sin sesión): acl_ids_allow, app_server_*, cafe_is_group_member,
-- es_can_read, es_doc_acl_allows, es_is_entity_member, os_is_group_member,
-- os_owns_profile, osv_can_read, space_can_read, space_editor_role,
-- space_editor_status, space_is_owner, study_group_*, check_discount
-- (pantalla de suscripción de Audiomorphic) y las del café con PIN
-- (cafe_barista_login, cafe_ops_*, cafe_menu_*, cafe_manual_*, cafe_staff_*,
-- cafe_local_queue, cafe_set_item_status).

-- -----------------------------------------------------------------------------
-- A3 · search_path fijo en las 8 funciones que el asesor marca.
--      Son SECURITY INVOKER; el riesgo es bajo, pero así quedan cerradas.
-- -----------------------------------------------------------------------------
alter function public.access_role_rank(_role text)                                        set search_path = public, pg_temp;
alter function public.mesh_public_feed(p_at timestamp with time zone, p_id uuid, p_limit integer) set search_path = public, pg_temp;
alter function public.os_gov_tally(p_ballot_key text)                                     set search_path = public, pg_temp;
alter function public.osv_owner_id(_owner text)                                           set search_path = public, pg_temp;
alter function public.osv_owner_kind(_owner text)                                         set search_path = public, pg_temp;
alter function public.set_updated_at()                                                    set search_path = public, pg_temp;
alter function public.tg_scheduled_tasks_touch()                                          set search_path = public, pg_temp;
alter function public.user_settings_merge_prefs()                                         set search_path = public, pg_temp;

