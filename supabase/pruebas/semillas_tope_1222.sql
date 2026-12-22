-- Reejecutable: cd <repo> && .transfer/neuronas-1009/consulta.sh supabase/pruebas/semillas_tope_1222.sql
-- Prueba de tope de semillas por persona y día (SEG1222B). Todo en una
-- transacción que termina en excepción: no deja NADA. Los resultados salen en el mensaje.
create table public.zz_res(n text, espera text, obtuvo text, msg text, ok boolean);
create table public.zz_u(a uuid, b uuid);
insert into public.zz_u
  select (select id from auth.users where id::text like 'a5a21893%'),
         (select id from auth.users where id::text like 'ba2b2556%');
grant all on public.zz_res, public.zz_u to public;

create function public.zz_t(nombre text, sentencia text, espera text) returns void language plpgsql as $f$
declare n int; r text;
begin
  begin
    execute sentencia;
    get diagnostics n = row_count;
    r := case when n > 0 then 'filas>0' else 'filas=0' end;
  exception when others then
    insert into public.zz_res values (nombre, espera, 'error', left(sqlerrm, 90), espera = 'error');
    return;
  end;
  insert into public.zz_res values (nombre, espera, r, '', r = espera);
end $f$;
grant execute on function public.zz_t(text,text,text) to public;

create function public.zz_como(que text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', case que
    when 'a' then json_build_object('sub',(select a from public.zz_u)::text,'role','authenticated')::text
    when 'b' then json_build_object('sub',(select b from public.zz_u)::text,'role','authenticated')::text
    else '{"role":"anon"}' end, true);
  execute 'set local role ' || case when que = 'anon' then 'anon' else 'authenticated' end;
end $f$;
grant execute on function public.zz_como(text) to public;

-- Fixtures: receta de A (id 9001), cartera de A y B
insert into public.recipes_community (id, user_id, seeds, titulo)
  values (9001, (select a from public.zz_u), 0, 'Receta prueba A')
on conflict (id) do update set user_id = excluded.user_id, seeds = 0, titulo = excluded.titulo;
insert into public.wallets (user_id, semillas)
  values ((select a from public.zz_u), 0), ((select b from public.zz_u), 0)
on conflict (user_id) do update set semillas = 0;

-- ══ PRUEBAS DE TOPE POR PERSONA Y DÍA ══
select public.zz_como('b');

-- S1: B prepara la receta de A por primera vez hoy → suma 5 a A
select public.zz_t('S1 B prepara receta de A (1ª vez hoy)',
  $$select public.prep_recipe(9001)$$,
  'filas>0');
select public.zz_t('S1b cartera de A tiene 5',
  $$select 1 from public.wallets where user_id = (select a from public.zz_u) and semillas = 5$$,
  'filas>0');
select public.zz_t('S1c recipe_preps registra la prep de B',
  $$select 1 from public.recipe_preps where user_id = (select b from public.zz_u) and recipe_id = 9001 and dia = current_date$$,
  'filas>0');

-- S2: B prepara la MISMA receta el MISMO día → NO suma (on conflict do nothing)
select public.zz_t('S2 B prepara de nuevo la misma receta hoy',
  $$select public.prep_recipe(9001)$$,
  'filas>0');
select public.zz_t('S2b cartera de A sigue con 5 (no 10)',
  $$select 1 from public.wallets where user_id = (select a from public.zz_u) and semillas = 5$$,
  'filas>0');

-- S3: A (dueño de la receta) la prepara → NO suma a su propia cartera (v_owner = auth.uid)
select public.zz_como('a');
select public.zz_t('S3 A prepara su propia receta',
  $$select public.prep_recipe(9001)$$,
  'filas>0');
select public.zz_t('S3b cartera de A sigue con 5 (no suma a sí misma)',
  $$select 1 from public.wallets where user_id = (select a from public.zz_u) and semillas = 5$$,
  'filas>0');
select public.zz_t('S3c recipe_preps registra la prep de A',
  $$select 1 from public.recipe_preps where user_id = (select a from public.zz_u) and recipe_id = 9001 and dia = current_date$$,
  'filas>0');

-- ══ PRUEBAS DE POLÍTICA rc_insert_own (solo dueño inserta) ══
-- S4: B intenta insertar receta con user_id = A → falla por with check
select public.zz_como('b');
select public.zz_t('S4 B inserta receta con user_id = A (suplantar autoría)',
  $$insert into public.recipes_community (user_id, titulo) values ((select a from public.zz_u), 'Falsa')$$,
  'error');

-- S5: B inserta receta con su propio user_id → ok
select public.zz_t('S5 B inserta receta con su user_id',
  $$insert into public.recipes_community (user_id, titulo) values ((select b from public.zz_u), 'Propia de B')$$,
  'filas>0');

-- S6: anónimo no puede insertar
select public.zz_como('anon');
select public.zz_t('S6 anónimo inserta receta',
  $$insert into public.recipes_community (user_id, titulo) values ((select a from public.zz_u), 'Anon')$$,
  'error');

-- ══ PRUEBA SIN SESIÓN EN prep_recipe ══
select public.zz_como('anon');
select public.zz_t('S7 prep_recipe sin sesión lanza excepción',
  $$select public.prep_recipe(9001)$$,
  'error');

select public.zz_como('x');
reset role;
do $$ begin raise exception 'RESULTADOS %', (select json_agg(json_build_object('n',n,'ok',ok,'espera',espera,'obtuvo',obtuvo,'msg',msg) order by n) from public.zz_res); end $$;
