-- Reversa de 20261223000000_semillas_tope_por_persona.sql
-- 1) Elimina la tabla recipe_preps
drop table if exists public.recipe_preps;

-- 2) Restaura prep_recipe a la versión de la parte B (sin control de tope diario)
create or replace function public.prep_recipe(p_recipe bigint)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare v_owner uuid;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;
  update public.recipes_community set seeds = seeds + 5 where id = p_recipe returning user_id into v_owner;
  if v_owner is not null and v_owner <> auth.uid() then
    insert into public.wallets(user_id, semillas) values (v_owner, 5)
    on conflict (user_id) do update set semillas = wallets.semillas + 5, updated_at = now();
  end if;
end;
$fn$;

revoke execute on function public.prep_recipe(p_recipe bigint) from public, anon;
grant execute on function public.prep_recipe(p_recipe bigint) to authenticated;

-- 3) Restaura la política rc_insert_authenticated (cualquier autenticado inserta)
drop policy if exists rc_insert_own on public.recipes_community;
create policy rc_insert_authenticated on public.recipes_community
  for insert to authenticated
  with check (true);
