-- SEG1222D · Café: tope de intentos de PIN por zona y consumo de stock con PIN.
-- NO aplicada: lo decide Maggasukha. Reversa: supabase/reversas/20261223010000_cafe_pin_intentos_rollback.sql
--
-- Las funciones del café nacieron fuera de este repositorio y su código no está aquí. Por eso
-- la migración no lo adivina: copia `cafe_ops_ok` tal como esté en la base, le pone el tope
-- delante y, si algo no es como se espera, se detiene antes de cambiar nada.
--
-- ANTES DE APLICAR, mira qué funciones del café escapan al tope:
--   select oid::regprocedure, prosrc ilike '%cafe_ops_ok%' as usa_el_tope,
--          prosrc ~* 'raise\s+exception' as lanza_error
--     from pg_proc where pronamespace = 'public'::regnamespace and proname like 'cafe\_%'
--      and (prosrc ilike '%cafe_ops_ok%' or array_to_string(proargnames, ',') ilike '%pin%');
--   · usa_el_tope = false → comprueba el PIN por su cuenta: hay que pasarla por cafe_ops_ok.
--   · lanza_error = true  → si el error salta por un PIN malo, deshace también la anotación del
--     fallo (misma transacción) y el intento no cuenta: tiene que devolver falso.

-- 0) Comprobaciones: si algo no cuadra, nada cambia.
do $previo$
declare
  v_ops oid := to_regprocedure('public.cafe_ops_ok(text,text)');
begin
  if v_ops is null
     or pg_get_function_arguments(v_ops) <> 'p_zone text, p_pin text'
     or pg_get_function_result(v_ops) <> 'boolean' then
    raise exception 'Se esperaba public.cafe_ops_ok(p_zone text, p_pin text) returns boolean; hay: %',
      coalesce(pg_get_function_arguments(v_ops) || ' → ' || pg_get_function_result(v_ops), 'ninguna');
  end if;
  if to_regprocedure('public.cafe_stock_consume(text,jsonb)') is null then
    raise exception 'Falta public.cafe_stock_consume(text, jsonb), la función que descuenta el stock';
  end if;
end;
$previo$;

-- 1) Fallos de PIN por zona y minuto. Sin políticas: ningún cliente la lee ni la escribe.
create table if not exists public.cafe_pin_fallos (
  zone   text        not null,
  minuto timestamptz not null,
  n      int         not null default 1,
  primary key (zone, minuto)
);
create index if not exists cafe_pin_fallos_minuto_idx on public.cafe_pin_fallos (minuto);
alter table public.cafe_pin_fallos enable row level security;
revoke all on table public.cafe_pin_fallos from public, anon, authenticated;

-- 2) Copia de la comprobación original. Solo se copia si cafe_ops_ok aún no es la del tope:
--    así, repetir la migración no copia el tope sobre sí mismo.
do $copia$
declare
  v_ops oid := to_regprocedure('public.cafe_ops_ok(text,text)');
begin
  if (select prosrc from pg_proc where oid = v_ops) ilike '%cafe_ops_ok_sin_tope%' then
    return;
  end if;
  execute regexp_replace(
    pg_get_functiondef(v_ops),
    '^CREATE OR REPLACE FUNCTION public\.cafe_ops_ok\(',
    'CREATE OR REPLACE FUNCTION public.cafe_ops_ok_sin_tope(');
end;
$copia$;
-- Interna: abierta a clientes, sería la puerta para saltarse el tope.
revoke execute on function public.cafe_ops_ok_sin_tope(text, text) from public, anon, authenticated;

-- 3) cafe_ops_ok con tope: 10 fallos en 15 minutos por zona → falso sin mirar el PIN.
--    Quien ya la llama recibe el tope sin cambiar nada.
create or replace function public.cafe_ops_ok(p_zone text, p_pin text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  -- Mayúsculas y espacios no abren otro contador para la misma zona.
  v_zona   text := left(lower(regexp_replace(coalesce(p_zone, ''), '\s+', '', 'g')), 120);
  v_fallos bigint;
begin
  -- Un GET de la API llega en solo lectura: el fallo no se podría anotar, así que no se comprueba.
  if current_setting('transaction_read_only') = 'on' then return false; end if;

  -- Un intento a la vez por zona: en paralelo, muchos leerían el contador antes de que suba.
  perform pg_advisory_xact_lock(hashtextextended('cafe_pin:' || v_zona, 0));

  select coalesce(sum(f.n), 0) into v_fallos
    from public.cafe_pin_fallos f
   where f.zone = v_zona
     and f.minuto >= date_trunc('minute', now()) - interval '15 minutes';
  if v_fallos >= 10 then return false; end if;

  if coalesce(public.cafe_ops_ok_sin_tope(p_zone, p_pin), false) then return true; end if;

  insert into public.cafe_pin_fallos as f (zone, minuto, n)
  values (v_zona, date_trunc('minute', now()), 1)
  on conflict (zone, minuto) do update set n = f.n + 1;

  -- Limpieza de fallos caducados, por tandas y sin esperar a otras sesiones.
  delete from public.cafe_pin_fallos d
   where (d.zone, d.minuto) in (
     select v.zone, v.minuto from public.cafe_pin_fallos v
      where v.minuto < now() - interval '1 hour'
      limit 200 for update skip locked);
  return false;
end;
$fn$;
-- Se queda con anon a propósito, como dejó escrito la parte A del 22-12: la usan las pantallas
-- del café sin sesión, con zona y PIN. El tope es lo que ahora la protege.
revoke execute on function public.cafe_ops_ok(text, text) from public;
grant execute on function public.cafe_ops_ok(text, text) to anon, authenticated, service_role;

-- 4) La API corre las funciones STABLE en solo lectura y ahí el tope siempre diría que no:
--    las del café que pasan por cafe_ops_ok se marcan VOLATILE. Su código no cambia.
do $volatiles$
declare
  v_fn regprocedure;
begin
  for v_fn in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f' and p.provolatile <> 'v'
       and p.proname like 'cafe\_%' and p.proname <> 'cafe_ops_ok_sin_tope'
       and p.prosrc ilike '%cafe_ops_ok%'
  loop
    execute format('alter function %s volatile', v_fn);
  end loop;
end;
$volatiles$;

-- 5) Consumo de stock con PIN. El descuento lo sigue haciendo la función de siempre
--    (p_zone, p_uses), que continúa cerrada: solo service_role y esta la alcanzan.
--    Falso si el PIN no vale, si la zona está en pausa o si el descuento responde falso.
create or replace function public.cafe_stock_consume(p_zone text, p_pin text, p_uses jsonb)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_resultado text;
begin
  if not public.cafe_ops_ok(p_zone, p_pin) then return false; end if;
  select (public.cafe_stock_consume(p_zone, p_uses))::text into v_resultado;
  return v_resultado is distinct from 'false';
end;
$fn$;
revoke execute on function public.cafe_stock_consume(text, text, jsonb) from public, anon;
grant execute on function public.cafe_stock_consume(text, text, jsonb) to authenticated;
