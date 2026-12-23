-- Prueba de 20261224100000_semillas_cartera.sql en una base vacía: psql -v ON_ERROR_STOP=1 -f supabase/pruebas/semillas_cartera.sql
-- La de 1.000 gastos a la vez está en semillas_cartera_concurrencia.sh.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prueba.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
create table if not exists public.recipes_community (id bigint primary key, user_id uuid);
create table if not exists public.recipe_preps (user_id uuid not null, recipe_id bigint not null, dia date not null default current_date, primary key (user_id, recipe_id, dia));
\ir ../migrations/20261224100000_semillas_cartera.sql
\ir ../migrations/20261224100000_semillas_cartera.sql

create or replace function public.debe_fallar(q text, porque text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || porque || '%' then raise exception 'falló por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'debía fallar: %', q;
end $$;
create or replace function public.cuadra(d uuid) returns void language plpgsql as $$
begin
  assert (select coalesce(sum(restante), 0) from public.semillas_lotes where dueno = d)
       = (select coalesce(sum(cantidad), 0) from public.semillas_movimientos where dueno = d), 'el saldo es la suma del historial';
end $$;

-- Permisos: nadie toca tablas; las que mueven saldo son solo del servidor.
set role anon;
select debe_fallar('select public.semillas_mi_cartera()', 'permission denied');
select debe_fallar('select public.semillas_traer_cafe()', 'permission denied');
set role authenticated;
select debe_fallar('select * from public.semillas_lotes', 'permission denied');
select debe_fallar('update public.semillas_ajustes set encendidas = true', 'permission denied');
select debe_fallar($q$select public.semillas_dar('00000000-0000-0000-0000-00000000000a','comprada',5,null,'x')$q$, 'permission denied');
select debe_fallar($q$select public.semillas_reservar('00000000-0000-0000-0000-00000000000a','ia',5,'x')$q$, 'permission denied');
select debe_fallar($q$select public.semillas_liquidar(gen_random_uuid(),5)$q$, 'permission denied');
select debe_fallar('select public.semillas_caducar()', 'permission denied');
select debe_fallar('select public.semillas_mi_cartera()', 'iniciar sesión');

-- Apagado de fábrica: ni gasto ni Café.
set role service_role;
select semillas_dar('00000000-0000-0000-0000-00000000000a', 'regalo', 100, now() + interval '5 days', 'r1');
select debe_fallar($q$select public.semillas_reservar('00000000-0000-0000-0000-00000000000a','ia',5,'x')$q$, 'todavía no se pueden gastar');
set role authenticated;
set prueba.uid = '00000000-0000-0000-0000-00000000000a';
select debe_fallar('select public.semillas_traer_cafe()', 'todavía no se pueden traer');
do $$ begin assert (semillas_mi_cartera()->>'encendidas') = 'false'; assert (semillas_mi_cartera()->>'saldo')::numeric = 100; end $$;
reset role;
update public.semillas_ajustes set encendidas = true;
\ir ../migrations/20261224100000_semillas_cartera.sql
do $$ begin assert (select encendidas from public.semillas_ajustes), 'repetir la migración no cambia el interruptor'; end $$;

do $$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; r uuid; r2 uuid;
begin
  perform semillas_dar(a, 'comprada', 50, null, 'c1');
  perform semillas_dar(a, 'plan', 80, now() + interval '30 days', 'p1');
  assert semillas_dar(a, 'comprada', 50, null, 'c1') = (select id from semillas_lotes where dueno = a and clave = 'c1'), 'la misma entrega no suma dos veces';
  perform debe_fallar(format('select semillas_dar(%L, ''comprada'', 51, null, ''c1'')', a), 'otra entrega');
  perform debe_fallar(format('select semillas_dar(%L, ''comprada'', 5, now(), ''c2'')', a), 'check constraint');
  perform debe_fallar(format('select semillas_dar(%L, ''regalo'', 5, null, ''c3'')', a), 'check constraint');
  perform debe_fallar(format('select semillas_dar(%L, ''regalo'', -5, now(), ''c4'')', a), 'check constraint');

  -- 100 regalo + 80 plan + 50 compradas: 190 toma 100 + 80 + 10.
  r := semillas_reservar(a, 'refuerzo', 190, 'k1');
  assert r = semillas_reservar(a, 'refuerzo', 190, 'k1'), 'repetir la clave no aparta dos veces';
  perform debe_fallar(format('select semillas_reservar(%L, ''refuerzo'', 5, ''k1'')', a), 'otra reserva');
  assert (select restante from semillas_lotes where dueno = a and clave = 'r1') = 0;
  assert (select restante from semillas_lotes where dueno = a and clave = 'c1') = 40, 'las compradas, las últimas';
  perform cuadra(a);
  perform debe_fallar(format('select semillas_reservar(%L, ''ia'', 41, ''k2'')', a), 'suficientes');
  assert not exists (select 1 from semillas_reservas where clave = 'k2'), 'si no alcanza no queda nada a medias';

  -- Medido 120: vuelven 70 (10 compradas y 60 del plan). Repetir no cobra otra vez.
  assert semillas_liquidar(r, 120) = 120;
  assert semillas_liquidar(r, 5) = 120;
  assert (select restante from semillas_lotes where dueno = a and clave = 'c1') = 50;
  assert (select restante from semillas_lotes where dueno = a and clave = 'p1') = 60;
  perform cuadra(a);

  -- Nunca se cobra más de lo apartado, y cancelar devuelve todo aunque se apague.
  r := semillas_reservar(a, 'ia', 10, 'k3'); assert semillas_liquidar(r, 999) = 10;
  r := semillas_reservar(a, 'ia', 10, 'k4');
  update semillas_ajustes set encendidas = false;
  assert semillas_liquidar(r, 0) = 0;
  update semillas_ajustes set encendidas = true;
  assert (select sum(restante) from semillas_lotes where dueno = a) = 100;
  perform debe_fallar(format('select semillas_liquidar(%L, -1)', r), 'negativo');
  perform debe_fallar(format('select semillas_reservar(%L, ''votos'', 1, ''k5'')', a), 'servicio desconocido');
  perform debe_fallar(format('select semillas_reservar(%L, ''ia'', 0, ''k6'')', a), 'mayor que cero');
  perform cuadra(a);
end $$;

-- Límites: manda el más estricto y lo apartado cuenta.
set role authenticated;
select semillas_poner_tope('todo', 'mes', 160);
select semillas_poner_tope('ia', 'dia', 25);
reset role;
do $$
declare a uuid := '00000000-0000-0000-0000-00000000000a'; r uuid;
begin
  -- Van gastadas 130 en el mes y 10 de IA hoy.
  perform debe_fallar(format('select semillas_reservar(%L, ''ia'', 16, ''t1'')', a), 'límite de gasto (25');
  r := semillas_reservar(a, 'ia', 15, 't2');
  perform debe_fallar(format('select semillas_reservar(%L, ''almacen'', 16, ''t3'')', a), 'límite de gasto (160');
  perform semillas_liquidar(r, 0);
  perform semillas_liquidar(semillas_reservar(a, 'almacen', 16, 't4'), 0);
end $$;
set role authenticated;
select semillas_poner_tope('todo', 'mes', 0);
reset role;
select debe_fallar($q$select semillas_reservar('00000000-0000-0000-0000-00000000000a','almacen',1,'t5')$q$, 'límite de gasto');
set role authenticated;
select semillas_poner_tope('todo', 'mes', null);
reset role;

-- Caducidad: no se gasta lo caducado, se anota una vez y lo devuelto a un lote caducado también caduca.
do $$
declare b uuid := '00000000-0000-0000-0000-00000000000b'; r uuid;
begin
  perform semillas_dar(b, 'regalo', 30, now() + interval '1 day', 'r');
  r := semillas_reservar(b, 'ia', 10, 'k');
  update semillas_lotes set caduca = now() - interval '1 second' where dueno = b;
  perform debe_fallar(format('select semillas_reservar(%L, ''ia'', 1, ''k2'')', b), 'suficientes');
  assert semillas_caducar() = 1; assert semillas_caducar() = 0;
  perform semillas_liquidar(r, 4); perform cuadra(b);
  assert semillas_caducar() = 1; perform cuadra(b);
  assert (select sum(restante) from semillas_lotes where dueno = b) = 0;
end $$;

-- Café: solo preparaciones de otras personas, de este mes, sin repetir y con tope.
insert into recipes_community values (1, '00000000-0000-0000-0000-00000000000c'), (2, '00000000-0000-0000-0000-00000000000a');
insert into recipe_preps values
  ('00000000-0000-0000-0000-00000000000a', 1, (now() at time zone 'utc')::date), ('00000000-0000-0000-0000-00000000000b', 1, (now() at time zone 'utc')::date),
  ('00000000-0000-0000-0000-00000000000c', 1, (now() at time zone 'utc')::date), ('00000000-0000-0000-0000-00000000000a', 1, (now() at time zone 'utc')::date - 40);
set role authenticated;
set prueba.uid = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  assert semillas_traer_cafe() = 10; assert semillas_traer_cafe() = 0;
  assert semillas_mi_cartera()->'lotes'->0->>'origen' = 'ganada';
end $$;
reset role;
insert into recipe_preps select gen_random_uuid(), 1, (now() at time zone 'utc')::date from generate_series(1, 200);
set role authenticated;
do $$ begin assert semillas_traer_cafe() = 490, 'hasta el tope de 500'; assert semillas_traer_cafe() = 0; end $$;
reset role;

-- El historial no se reescribe, salvo que se borre la cuenta entera.
select debe_fallar('update semillas_movimientos set cantidad = 1', 'no se cambia');
select debe_fallar('delete from semillas_movimientos', 'no se cambia');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
do $$ begin assert not exists (select 1 from semillas_movimientos where dueno = '00000000-0000-0000-0000-00000000000a'); end $$;
\echo semillas_cartera: bien
