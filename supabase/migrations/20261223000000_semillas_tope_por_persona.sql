-- SEG1222B · 2026-12-23 · Semillas: tope por persona y día; recetas solo a tu nombre
-- 1) Tabla de preparaciones por persona, receta y día (RLS activa, sin políticas)
create table if not exists public.recipe_preps (
  user_id  uuid not null,
  recipe_id bigint not null,
  dia date not null default current_date,
  primary key (user_id, recipe_id, dia)
);
alter table public.recipe_preps enable row level security;
-- Sin políticas: solo service_role puede leer/escribir directamente; la app usa prep_recipe

-- 2) prep_recipe reescrita: inserta en recipe_preps con on conflict do nothing;
--    solo suma semillas si la fila es nueva (evita doble conteo el mismo día)
create or replace function public.prep_recipe(p_recipe bigint)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_owner uuid;
  v_inserted boolean;
begin
  if auth.uid() is null then raise exception 'sin sesión'; end if;

  -- Intenta registrar la preparación; si ya existe (mismo user/receta/día), no hace nada
  insert into public.recipe_preps (user_id, recipe_id, dia)
  values (auth.uid(), p_recipe, current_date)
  on conflict (user_id, recipe_id, dia) do nothing
  returning true into v_inserted;

  -- Solo suma semillas si la inserción fue nueva (la fila no existía)
  if v_inserted then
    update public.recipes_community
       set seeds = seeds + 5
     where id = p_recipe
   returning user_id into v_owner;

    if v_owner is not null and v_owner <> auth.uid() then
      insert into public.wallets (user_id, semillas)
      values (v_owner, 5)
      on conflict (user_id) do update
        set semillas = wallets.semillas + 5,
            updated_at = now();
    end if;
  end if;
end;
$fn$;

revoke execute on function public.prep_recipe(p_recipe bigint) from public, anon;
grant execute on function public.prep_recipe(p_recipe bigint) to authenticated;

-- 3) Política de inserción en recipes_community: solo el dueño (user_id = auth.uid())
drop policy if exists rc_insert_authenticated on public.recipes_community;
create policy rc_insert_own on public.recipes_community
  for insert to authenticated
  with check (user_id = auth.uid());
