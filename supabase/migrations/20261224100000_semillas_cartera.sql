-- SEM1223 · 2026-12-23 · Cartera de Semillas para los servidores StarSeed.
-- Contrato: architecture/servidores-starseed-semillas-1223.md §4.
-- Nace APAGADA: con `semillas_ajustes.encendidas = false` nada se reserva ni se gasta.
-- No toca `wallets`, `economy_ledger` ni `prep_recipe`.

create table if not exists public.semillas_ajustes (
  unica boolean primary key default true check (unica),
  encendidas boolean not null default false,
  tope_cafe_mes numeric(14,2) not null default 500 check (tope_cafe_mes >= 0)
);
insert into public.semillas_ajustes (unica) values (true) on conflict do nothing;

create table if not exists public.semillas_lotes (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null references auth.users(id) on delete cascade,
  origen text not null check (origen in ('regalo', 'ganada', 'plan', 'comprada')),
  cantidad numeric(14,2) not null check (cantidad > 0),
  restante numeric(14,2) not null,
  caduca timestamptz,
  clave text not null,
  creado timestamptz not null default now(),
  unique (dueno, clave),
  check (restante >= 0 and restante <= cantidad),
  -- Las compradas no caducan nunca; las demás siempre dicen cuándo.
  check ((origen = 'comprada') = (caduca is null))
);
create index if not exists semillas_lotes_gasto on public.semillas_lotes (dueno, caduca) where restante > 0;

create table if not exists public.semillas_reservas (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null references auth.users(id) on delete cascade,
  clave text not null,
  servicio text not null,
  reservado numeric(14,2) not null check (reservado > 0),
  gastado numeric(14,2) check (gastado >= 0 and gastado <= reservado),
  creada timestamptz not null default now(),
  cerrada timestamptz,
  unique (dueno, clave),
  check ((gastado is null) = (cerrada is null))
);
create table if not exists public.semillas_reserva_lotes (
  reserva uuid not null references public.semillas_reservas(id) on delete cascade,
  lote uuid not null references public.semillas_lotes(id) on delete cascade,
  cantidad numeric(14,2) not null check (cantidad > 0),
  primary key (reserva, lote)
);

create table if not exists public.semillas_movimientos (
  id bigint generated always as identity primary key,
  dueno uuid not null references auth.users(id) on delete cascade,
  lote uuid not null,
  reserva uuid,
  tipo text not null check (tipo in ('alta', 'reserva', 'devolucion', 'caducidad')),
  cantidad numeric(14,2) not null check (cantidad <> 0),
  creado timestamptz not null default now()
);
create index if not exists semillas_movimientos_dueno on public.semillas_movimientos (dueno, id desc);

create table if not exists public.semillas_topes (
  dueno uuid not null references auth.users(id) on delete cascade,
  ambito text not null check (ambito in ('todo', 'almacen', 'neurona-virtual', 'refuerzo', 'ia', 'abrir')),
  periodo text not null check (periodo in ('dia', 'mes')),
  tope numeric(14,2) not null check (tope >= 0),
  primary key (dueno, ambito, periodo)
);

alter table public.semillas_ajustes enable row level security;
alter table public.semillas_lotes enable row level security;
alter table public.semillas_reservas enable row level security;
alter table public.semillas_reserva_lotes enable row level security;
alter table public.semillas_movimientos enable row level security;
alter table public.semillas_topes enable row level security;
-- Sin políticas ni permisos: solo se entra por las funciones de abajo.
revoke all on public.semillas_ajustes, public.semillas_lotes, public.semillas_reservas, public.semillas_reserva_lotes,
  public.semillas_movimientos, public.semillas_topes from public, anon, authenticated;

-- El historial no se reescribe. Solo desaparece si se borra la cuenta entera.
create or replace function public.semillas_historial_fijo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.dueno) then return old; end if;
  raise exception 'el historial de Semillas no se cambia';
end $$;
revoke all on function public.semillas_historial_fijo() from public, anon, authenticated;
drop trigger if exists semillas_historial_fijo on public.semillas_movimientos;
create trigger semillas_historial_fijo before update or delete on public.semillas_movimientos
  for each row execute function public.semillas_historial_fijo();

-- Todo lo que mueve Semillas de una persona pasa de uno en uno.
create or replace function public.semillas_turno(p_dueno uuid) returns void
language sql set search_path = '' as $$ select pg_advisory_xact_lock(hashtextextended('semillas:' || p_dueno::text, 0)) $$;
revoke all on function public.semillas_turno(uuid) from public, anon, authenticated;

create or replace function public.semillas_dar(p_dueno uuid, p_origen text, p_cantidad numeric, p_caduca timestamptz, p_clave text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_lote public.semillas_lotes;
begin
  perform public.semillas_turno(p_dueno);
  select * into v_lote from public.semillas_lotes where dueno = p_dueno and clave = p_clave;
  if found then
    if v_lote.origen <> p_origen or v_lote.cantidad <> round(p_cantidad, 2) then raise exception 'esa clave ya se usó para otra entrega'; end if;
    return v_lote.id;
  end if;
  insert into public.semillas_lotes (dueno, origen, cantidad, restante, caduca, clave)
    values (p_dueno, p_origen, p_cantidad, p_cantidad, p_caduca, p_clave) returning * into v_lote;
  insert into public.semillas_movimientos (dueno, lote, tipo, cantidad) values (p_dueno, v_lote.id, 'alta', v_lote.cantidad);
  return v_lote.id;
end $$;
revoke all on function public.semillas_dar(uuid, text, numeric, timestamptz, text) from public, anon, authenticated;
grant execute on function public.semillas_dar(uuid, text, numeric, timestamptz, text) to service_role;

-- Aparta el máximo estimado ANTES de empezar. La misma clave nunca aparta dos veces.
create or replace function public.semillas_reservar(p_dueno uuid, p_servicio text, p_cantidad numeric, p_clave text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_reserva public.semillas_reservas; v_falta numeric := round(p_cantidad, 2); v_toma numeric; l record; t record; v_usado numeric;
begin
  if p_servicio not in ('almacen', 'neurona-virtual', 'refuerzo', 'ia', 'abrir') then raise exception 'servicio desconocido'; end if;
  if v_falta is null or v_falta <= 0 then raise exception 'la cantidad tiene que ser mayor que cero'; end if;
  perform public.semillas_turno(p_dueno);
  select * into v_reserva from public.semillas_reservas where dueno = p_dueno and clave = p_clave;
  if found then
    if v_reserva.servicio <> p_servicio or v_reserva.reservado <> v_falta then raise exception 'esa clave ya se usó para otra reserva'; end if;
    return v_reserva.id;
  end if;
  if not (select encendidas from public.semillas_ajustes) then raise exception 'las Semillas todavía no se pueden gastar'; end if;

  for t in select * from public.semillas_topes where dueno = p_dueno and ambito in ('todo', p_servicio) loop
    select coalesce(sum(coalesce(gastado, reservado)), 0) into v_usado from public.semillas_reservas
      where dueno = p_dueno and (t.ambito = 'todo' or servicio = t.ambito)
        and creada >= date_trunc(case t.periodo when 'dia' then 'day' else 'month' end, now() at time zone 'utc') at time zone 'utc';
    if v_usado + v_falta > t.tope then raise exception 'pasa del límite de gasto (% por %)', t.tope, t.periodo; end if;
  end loop;

  insert into public.semillas_reservas (dueno, clave, servicio, reservado) values (p_dueno, p_clave, p_servicio, v_falta) returning * into v_reserva;
  -- Primero lo que antes caduca; las compradas, al final.
  for l in select id, restante from public.semillas_lotes
    where dueno = p_dueno and restante > 0 and (caduca is null or caduca > now())
    order by caduca nulls last, creado, id for update loop
    exit when v_falta <= 0;
    v_toma := least(l.restante, v_falta);
    update public.semillas_lotes set restante = restante - v_toma where id = l.id;
    insert into public.semillas_reserva_lotes values (v_reserva.id, l.id, v_toma);
    insert into public.semillas_movimientos (dueno, lote, reserva, tipo, cantidad) values (p_dueno, l.id, v_reserva.id, 'reserva', -v_toma);
    v_falta := v_falta - v_toma;
  end loop;
  if v_falta > 0 then raise exception 'no hay Semillas suficientes'; end if;
  return v_reserva.id;
end $$;
revoke all on function public.semillas_reservar(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.semillas_reservar(uuid, text, numeric, text) to service_role;

-- Cobra lo medido (nunca más de lo apartado) y devuelve el resto a los lotes de donde salió. 0 = cancelar.
-- Funciona también con todo apagado: lo apartado siempre se puede devolver.
create or replace function public.semillas_liquidar(p_reserva uuid, p_real numeric)
returns numeric language plpgsql security definer set search_path = '' as $$
declare v public.semillas_reservas; v_gasto numeric; v_devolver numeric; v_toma numeric; l record;
begin
  if p_real is null or p_real < 0 then raise exception 'el gasto medido no puede ser negativo'; end if;
  select * into v from public.semillas_reservas where id = p_reserva;
  if not found then raise exception 'esa reserva no existe'; end if;
  perform public.semillas_turno(v.dueno);
  select * into v from public.semillas_reservas where id = p_reserva;
  if v.cerrada is not null then return v.gastado; end if;
  v_gasto := least(round(p_real, 2), v.reservado);
  v_devolver := v.reservado - v_gasto;
  -- Se devuelve al revés de como se tomó: vuelve antes lo que más dura.
  for l in select r.lote, r.cantidad from public.semillas_reserva_lotes r join public.semillas_lotes s on s.id = r.lote
    where r.reserva = v.id order by s.caduca desc nulls first, s.creado desc, s.id desc loop
    exit when v_devolver <= 0;
    v_toma := least(l.cantidad, v_devolver);
    update public.semillas_lotes set restante = restante + v_toma where id = l.lote;
    insert into public.semillas_movimientos (dueno, lote, reserva, tipo, cantidad) values (v.dueno, l.lote, v.id, 'devolucion', v_toma);
    v_devolver := v_devolver - v_toma;
  end loop;
  update public.semillas_reservas set gastado = v_gasto, cerrada = now() where id = v.id;
  return v_gasto;
end $$;
revoke all on function public.semillas_liquidar(uuid, numeric) from public, anon, authenticated;
grant execute on function public.semillas_liquidar(uuid, numeric) to service_role;

-- Anota como caducado lo que ya no se podía gastar. Se puede repetir sin efecto.
create or replace function public.semillas_caducar() returns integer
language plpgsql security definer set search_path = '' as $$
declare d record; l record; n integer := 0;
begin
  for d in select distinct dueno from public.semillas_lotes where restante > 0 and caduca <= now() order by dueno loop
    perform public.semillas_turno(d.dueno);
    for l in select id, restante from public.semillas_lotes where dueno = d.dueno and restante > 0 and caduca <= now() for update loop
      update public.semillas_lotes set restante = 0 where id = l.id;
      insert into public.semillas_movimientos (dueno, lote, tipo, cantidad) values (d.dueno, l.id, 'caducidad', -l.restante);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.semillas_caducar() from public, anon, authenticated;
grant execute on function public.semillas_caducar() to service_role;

create or replace function public.semillas_mi_cartera() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  return jsonb_build_object(
    'encendidas', (select encendidas from public.semillas_ajustes),
    'saldo', (select coalesce(sum(restante), 0) from public.semillas_lotes where dueno = v_yo and (caduca is null or caduca > now())),
    'lotes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'origen', origen, 'restante', restante, 'caduca', caduca) order by caduca nulls last, creado, id), '[]')
      from public.semillas_lotes where dueno = v_yo and restante > 0 and (caduca is null or caduca > now())),
    'topes', (select coalesce(jsonb_agg(jsonb_build_object('ambito', ambito, 'periodo', periodo, 'tope', tope) order by ambito, periodo), '[]') from public.semillas_topes where dueno = v_yo),
    'movimientos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', m.tipo, 'cantidad', m.cantidad, 'creado', m.creado, 'servicio', r.servicio) order by m.id desc), '[]')
      from (select * from public.semillas_movimientos where dueno = v_yo order by id desc limit 50) m left join public.semillas_reservas r on r.id = m.reserva)
  );
end $$;
revoke all on function public.semillas_mi_cartera() from public, anon;
grant execute on function public.semillas_mi_cartera() to authenticated;

-- p_tope null = quitar el límite.
create or replace function public.semillas_poner_tope(p_ambito text, p_periodo text, p_tope numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  perform public.semillas_turno(v_yo);
  if p_tope is null then
    delete from public.semillas_topes where dueno = v_yo and ambito = p_ambito and periodo = p_periodo;
  else
    insert into public.semillas_topes values (v_yo, p_ambito, p_periodo, p_tope)
      on conflict (dueno, ambito, periodo) do update set tope = excluded.tope;
  end if;
end $$;
revoke all on function public.semillas_poner_tope(text, text, numeric) from public, anon;
grant execute on function public.semillas_poner_tope(text, text, numeric) to authenticated;

-- Trae lo ganado este mes en el Café. Se calcula desde `recipe_preps`, que solo escribe el servidor: 5 por cada
-- preparación de otra persona, con tope mensual. No lee ni descuenta `wallets.semillas`.
create or replace function public.semillas_traer_cafe() returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid(); v_mes date := date_trunc('month', now() at time zone 'utc')::date;
  v_base text := 'cafe:' || to_char(now() at time zone 'utc', 'YYYY-MM') || ':'; v_ganado numeric; v_traido numeric; v_nuevo numeric;
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  if not (select encendidas from public.semillas_ajustes) then raise exception 'las Semillas todavía no se pueden traer'; end if;
  perform public.semillas_turno(v_yo);
  select 5 * count(*) into v_ganado from public.recipe_preps p join public.recipes_community r on r.id = p.recipe_id
    where r.user_id = v_yo and p.user_id <> v_yo and p.dia >= v_mes;
  select coalesce(sum(cantidad), 0) into v_traido from public.semillas_lotes where dueno = v_yo and left(clave, length(v_base)) = v_base;
  v_nuevo := least(v_ganado, (select tope_cafe_mes from public.semillas_ajustes)) - v_traido;
  if v_nuevo <= 0 then return 0; end if;
  perform public.semillas_dar(v_yo, 'ganada', v_nuevo, now() + interval '12 months', v_base || gen_random_uuid());
  return v_nuevo;
end $$;
revoke all on function public.semillas_traer_cafe() from public, anon;
grant execute on function public.semillas_traer_cafe() to authenticated;
