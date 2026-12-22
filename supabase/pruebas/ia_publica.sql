-- Prueba de 20261224010000_ia_publica.sql en una base vacía: psql -v ON_ERROR_STOP=1 -f supabase/pruebas/ia_publica.sql
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prueba.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c') on conflict do nothing;
\ir ../migrations/20261224010000_ia_publica.sql
\ir ../migrations/20261224010000_ia_publica.sql

create or replace function public.debe_fallar(q text, porque text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || porque || '%' then raise exception 'falló por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'debía fallar: %', q;
end $$;

set role anon;
select debe_fallar('select public.ia_publica_pedir(''x'')', 'permission denied');
set role authenticated;
select debe_fallar('select * from public.ia_publica_nodos', 'permission denied');
select debe_fallar('select public.ia_publica_pedir(''x'')', 'iniciar sesión');

do $$
declare n uuid; r record; l text;
begin
  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000a', false);
  n := public.ia_publica_ofrecer('mac');
  assert n = public.ia_publica_ofrecer('mac'), 'el mismo aparato es el mismo nodo';
  assert not exists (select 1 from public.ia_publica_pedir('mia')), 'no se pregunta a sí misma';

  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000b', false);
  select * into r from public.ia_publica_pedir('oferta-b');
  assert r.nodo = n;
  assert not exists (select 1 from public.ia_publica_recoger(n)), 'otra persona no recoge';
  perform public.ia_publica_responder(r.sesion, 'falsa');
  assert public.ia_publica_leer(r.sesion) is null, 'ni responde por el nodo';

  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000a', false);
  assert (select oferta from public.ia_publica_recoger(n)) = 'oferta-b';
  assert not exists (select 1 from public.ia_publica_recoger(n)), 'se entrega una vez';
  perform public.ia_publica_responder(r.sesion, 'respuesta-a');
  assert public.ia_publica_leer(r.sesion) is null, 'solo la lee quien preguntó';

  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000b', false);
  assert public.ia_publica_leer(r.sesion) = 'respuesta-a';
  assert public.ia_publica_leer(r.sesion) is null, 'y una sola vez';
  for i in 2..40 loop perform public.ia_publica_pedir('x'); end loop;
  perform public.debe_fallar('select public.ia_publica_pedir(''x'')', 'cupo del día');

  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000c', false);
  assert exists (select 1 from public.ia_publica_pedir('x')), 'el cupo es de cada persona';
  perform public.ia_publica_retirar(n);
  assert exists (select 1 from public.ia_publica_pedir('x')), 'nadie retira un nodo ajeno';
  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000a', false);
  perform public.ia_publica_retirar(n);
  perform set_config('prueba.uid', '00000000-0000-0000-0000-00000000000c', false);
  assert not exists (select 1 from public.ia_publica_pedir('x')), 'retirado, no hay nodo';
end $$;
reset role;
\ir ../reversas/20261224010000_ia_publica_rollback.sql
\echo 'ia_publica: todo bien'
