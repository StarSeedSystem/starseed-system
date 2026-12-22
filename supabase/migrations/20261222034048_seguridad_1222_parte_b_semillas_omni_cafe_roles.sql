-- Parte B (B1–B6) aplicada el 22-12 con el sí de Maggasukha. B7 (privilegios por defecto) se deja fuera: ver el informe.

-- B1 · prep_recipe: hoy cualquiera, sin sesión y sin límite, suma 5 semillas
--      a la cartera del autor de una receta. Se exige sesión y se quita anon.
create or replace function public.prep_recipe(p_recipe bigint)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare v_owner uuid;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  update recipes_community set seeds = seeds + 5 where id = p_recipe returning user_id into v_owner;
  if v_owner is not null and v_owner <> auth.uid() then
    insert into wallets(user_id, semillas) values (v_owner, 5)
    on conflict (user_id) do update set semillas = wallets.semillas + 5, updated_at = now();
  end if;
end;
$fn$;
revoke execute on function public.prep_recipe(p_recipe bigint) from public, anon;

-- B2 · cafe_stock_consume: hoy cualquiera puede dejar a cero el stock de
--      cualquier local (no pide PIN). Ningún código revisado la llama:
--      queda solo para service_role hasta que se rehaga con PIN.
revoke execute on function public.cafe_stock_consume(p_zone text, p_uses jsonb) from public, anon, authenticated;

-- B3 · Búsquedas por código del café: solo con sesión.
revoke execute on function public.cafe_find_account(p_code text) from public, anon;
revoke execute on function public.cafe_join_order(p_code text)   from public, anon;

-- B4 · Tablas omni_*: hoy un visitante sin sesión puede crear, cambiar y borrar
--      sesiones, presets y resonancias de cualquiera.
drop policy if exists "Public write omni_sessions"        on public.omni_sessions;
drop policy if exists "Authenticated insert omni_presets" on public.omni_presets;
drop policy if exists "Authenticated update omni_presets" on public.omni_presets;
drop policy if exists "Public insert omni_resonances"     on public.omni_resonances;
drop policy if exists "Public delete omni_resonances"     on public.omni_resonances;

-- Ya existen y se conservan: "Users can insert sessions." / "Users can delete their sessions."
-- (host_id = auth.uid()) y las tres de omni_presets por author_id.
create policy omni_sessions_update_host on public.omni_sessions
  for update to authenticated
  using (host_id = auth.uid() or allow_open_modifications is true)
  with check (host_id = auth.uid() or allow_open_modifications is true);
create policy omni_resonances_insert_own on public.omni_resonances
  for insert to authenticated with check (from_user_id = auth.uid());
create policy omni_resonances_delete_own on public.omni_resonances
  for delete to authenticated using (from_user_id = auth.uid());

-- B5 · inventory y recipes_community: hoy cualquier sesión escribe filas ajenas.
drop policy if exists inv_write_authenticated on public.inventory;
--      (inventory queda solo para service_role; rehacer con dueño por local cuando exista)
drop policy if exists rc_update_authenticated on public.recipes_community;
create policy rc_update_own on public.recipes_community
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- B6 · Guardia de roles de os_memberships: hoy 'admin ' (con espacio) o
--      'Admin\t' esquivan la lista de roles privilegiados. Se recorta el texto.
create or replace function public.os_memberships_guard_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  privileged constant text[] := array['admin','owner','moderator','mod','administrator','propietario','moderador','dueno','dueño'];
  is_owner boolean;
begin
  if new.role is not null then new.role := btrim(new.role, E' \t\r\n'); end if;
  if auth.role() = 'service_role' then
    return new;
  end if;
  if new.role is null or not (lower(new.role) = any (privileged)) then
    return new;
  end if;
  select exists (
    select 1 from public.os_groups g where g.slug = new.group_slug and g.owner_id = auth.uid()
    union all select 1 from public.os_pages p where p.slug = new.group_slug and p.owner_id = auth.uid()
    union all select 1 from public.os_events e where e.slug = new.group_slug and e.owner_id = auth.uid()
  ) into is_owner;
  if is_owner then
    return new;
  end if;
  new.role := 'miembro';
  return new;
end;
$fn$;
revoke execute on function public.os_memberships_guard_role() from public, anon, authenticated;

