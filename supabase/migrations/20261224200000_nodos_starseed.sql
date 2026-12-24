-- NOD1224 · 2026-12-24 · Nodos StarSeed: de dónde sale la capacidad que se paga con Semillas.
-- Contrato: architecture/nodos-starseed-1224.md. Va encima de 20261224100000_semillas_cartera.sql.
-- Nada se enciende solo: sin nodos dados de alta y sin cuentas de prueba, todo sigue igual que antes.
--
-- Semillas simuladas: las cuentas de prueba compran y contratan SIN cobro. Esas Semillas llevan `simulada = true`
-- toda su vida, solo se gastan en nodos de prueba y nunca se juntan con las de verdad.

-- 1. Marcas en la cartera --------------------------------------------------------------------------------------------
alter table public.semillas_lotes add column if not exists simulada boolean not null default false;
alter table public.semillas_reservas add column if not exists simulada boolean not null default false;
alter table public.semillas_reservas add column if not exists nodo text;
alter table public.semillas_topes drop constraint if exists semillas_topes_ambito_check;
alter table public.semillas_topes add constraint semillas_topes_ambito_check
  check (ambito in ('todo', 'almacen', 'neurona-virtual', 'contenedor', 'nodo-virtual', 'refuerzo', 'ia', 'abrir', 'vpn'));

create table if not exists public.semillas_pruebas (
  cuenta uuid primary key references auth.users(id) on delete cascade,
  hasta timestamptz,
  creada timestamptz not null default now()
);

create table if not exists public.starseed_nodos (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  nombre text not null,
  pais text not null,
  region text not null,
  url text not null check (url ~ '^https://[a-z0-9.-]+$'),
  huella text not null check (huella ~ '^[0-9a-f]{64}$'),
  activo boolean not null default false,
  prueba boolean not null default true,
  capacidad jsonb not null default '{}',
  visto timestamptz,
  creado timestamptz not null default now()
);

-- La persona decide en qué nodos puede gastar y cuánto al día. Un nodo no puede cobrar a quien no lo autorizó.
create table if not exists public.starseed_permisos (
  dueno uuid not null references auth.users(id) on delete cascade,
  nodo text not null references public.starseed_nodos(id) on delete cascade,
  tope_dia numeric(14,2) not null check (tope_dia >= 0),
  creado timestamptz not null default now(),
  primary key (dueno, nodo)
);

-- Todos los valores pueden cambiar con el tiempo. Un cambio es SIEMPRE una fila nueva con su fecha: las compras ya
-- hechas guardan lo que costaron y no se recalculan.
create table if not exists public.semillas_planes (
  id text primary key,
  nombre text not null,
  semillas_mes numeric(14,2) not null check (semillas_mes > 0),
  activo boolean not null default true
);
insert into public.semillas_planes (id, nombre, semillas_mes) values
  ('brote', 'Brote', 100), ('raiz', 'Raíz', 1000), ('bosque', 'Bosque', 5000), ('galaxia', 'Galaxia', 10000)
  on conflict (id) do nothing;

-- `concepto`: el id de un plan (precio al mes) o 'suelta' (precio de UNA Semilla comprada aparte).
create table if not exists public.semillas_precios (
  concepto text not null,
  desde timestamptz not null default now(),
  usd numeric(12,6) not null check (usd >= 0),
  primary key (concepto, desde)
);
insert into public.semillas_precios (concepto, desde, usd) values
  ('brote', '2026-12-23', 1), ('raiz', '2026-12-23', 10), ('bosque', '2026-12-23', 50), ('galaxia', '2026-12-23', 100), ('suelta', '2026-12-23', 0.01)
  on conflict do nothing;

-- Cuántas Semillas gasta cada cosa.
create table if not exists public.semillas_tarifas (desde timestamptz primary key, valores jsonb not null);
insert into public.semillas_tarifas values ('2026-12-23', '{"almacenGbMes":0.9,"discoGbMes":12,"vcpuHora":1.5,"ramGbHora":1,"salidaGb":2,"iaMilTokens":0.2,"vpnGb":2}')
  on conflict do nothing;

create table if not exists public.semillas_contratos (
  dueno uuid primary key references auth.users(id) on delete cascade,
  plan text not null references public.semillas_planes(id),
  simulado boolean not null,
  desde timestamptz not null default now()
);

create table if not exists public.semillas_compras (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null references auth.users(id) on delete cascade,
  clave text not null,
  concepto text not null,
  semillas numeric(14,2) not null check (semillas > 0),
  usd numeric(12,2) not null check (usd >= 0),
  divisa text,             -- si se pagó en otra divisa: cuál, cuánto y a qué cambio
  importe numeric(18,4),
  tipo_cambio numeric(18,8),
  simulada boolean not null,
  creada timestamptz not null default now(),
  unique (dueno, clave)
);

-- Granos del Café cambiados por Semillas, con el cambio que regía ese día.
create table if not exists public.semillas_cambios (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null references auth.users(id) on delete cascade,
  clave text not null,
  grano text not null,
  gramos numeric(14,2) not null check (gramos > 0),
  por_100g numeric(18,8) not null,
  semillas numeric(14,2) not null check (semillas > 0),
  simulado boolean not null,
  creado timestamptz not null default now(),
  unique (dueno, clave)
);
-- El cambio real de Granos tiene su propio interruptor: antes de encenderlo hay que comprobar que nadie puede escribir
-- su propio saldo de Granos en `wallets`.
alter table public.semillas_ajustes add column if not exists cambio_granos boolean not null default false;

alter table public.semillas_pruebas enable row level security;
alter table public.starseed_nodos enable row level security;
alter table public.starseed_permisos enable row level security;
alter table public.semillas_planes enable row level security;
alter table public.semillas_contratos enable row level security;
alter table public.semillas_compras enable row level security;
alter table public.semillas_precios enable row level security;
alter table public.semillas_tarifas enable row level security;
alter table public.semillas_cambios enable row level security;
revoke all on public.semillas_pruebas, public.starseed_nodos, public.starseed_permisos, public.semillas_planes,
  public.semillas_contratos, public.semillas_compras, public.semillas_precios, public.semillas_tarifas, public.semillas_cambios
  from public, anon, authenticated;

create or replace function public.semillas_es_prueba(p_cuenta uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.semillas_pruebas where cuenta = p_cuenta and (hasta is null or hasta > now()))
$$;
revoke execute on function public.semillas_es_prueba(uuid) from public, anon, authenticated;
grant execute on function public.semillas_es_prueba(uuid) to service_role;

create or replace function public.semillas_precio(p_concepto text) returns numeric
language sql stable security definer set search_path = '' as $$
  select usd from public.semillas_precios where concepto = p_concepto and desde <= now() order by desde desc limit 1
$$;
revoke execute on function public.semillas_precio(text) from public, anon, authenticated;
grant execute on function public.semillas_precio(text) to service_role;

create or replace function public.semillas_tarifa() returns jsonb
language sql stable security definer set search_path = '' as $$
  select valores || jsonb_build_object('desde', desde) from public.semillas_tarifas t where t.desde <= now() order by t.desde desc limit 1
$$;
revoke execute on function public.semillas_tarifa() from public, anon, authenticated;
grant execute on function public.semillas_tarifa() to service_role;

-- 2. Dar y reservar, ahora con la marca de simulada ------------------------------------------------------------------
drop function if exists public.semillas_dar(uuid, text, numeric, timestamptz, text);
create or replace function public.semillas_dar(p_dueno uuid, p_origen text, p_cantidad numeric, p_caduca timestamptz, p_clave text, p_simulada boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_lote public.semillas_lotes;
begin
  if p_simulada and not public.semillas_es_prueba(p_dueno) then raise exception 'esa cuenta no es de prueba'; end if;
  perform public.semillas_turno(p_dueno);
  select * into v_lote from public.semillas_lotes where dueno = p_dueno and clave = p_clave;
  if found then
    if v_lote.origen <> p_origen or v_lote.cantidad <> round(p_cantidad, 2) or v_lote.simulada <> p_simulada then
      raise exception 'esa clave ya se usó para otra entrega';
    end if;
    return v_lote.id;
  end if;
  insert into public.semillas_lotes (dueno, origen, cantidad, restante, caduca, clave, simulada)
    values (p_dueno, p_origen, p_cantidad, p_cantidad, p_caduca, p_clave, p_simulada) returning * into v_lote;
  insert into public.semillas_movimientos (dueno, lote, tipo, cantidad) values (p_dueno, v_lote.id, 'alta', v_lote.cantidad);
  return v_lote.id;
end $$;
revoke execute on function public.semillas_dar(uuid, text, numeric, timestamptz, text, boolean) from public, anon, authenticated;
grant execute on function public.semillas_dar(uuid, text, numeric, timestamptz, text, boolean) to service_role;

-- Entrega lo del plan de este mes si falta, al precio que rige hoy. Subir de plan a mitad de mes da y cuesta solo la
-- diferencia; bajar no quita nada de lo ya entregado.
create or replace function public.semillas_plan_del_mes(p_dueno uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_base text := 'plan:' || to_char(now() at time zone 'utc', 'YYYY-MM') || ':'; v record; v_dado numeric; v_pagado numeric; v_usd numeric;
begin
  perform public.semillas_turno(p_dueno);
  select c.plan, c.simulado, p.semillas_mes into v from public.semillas_contratos c join public.semillas_planes p on p.id = c.plan where c.dueno = p_dueno;
  -- Lo real no se entrega aquí hasta que exista un cobro de verdad.
  if not found or not v.simulado or not public.semillas_es_prueba(p_dueno) then return; end if;
  select coalesce(sum(semillas), 0), coalesce(sum(usd), 0) into v_dado, v_pagado from public.semillas_compras
    where dueno = p_dueno and simulada and left(clave, length(v_base)) = v_base;
  v_usd := public.semillas_precio(v.plan);
  if v.semillas_mes > v_dado and v_usd is not null then
    insert into public.semillas_compras (dueno, clave, concepto, semillas, usd, simulada)
      values (p_dueno, v_base || v.plan, v.plan, v.semillas_mes - v_dado, greatest(v_usd - v_pagado, 0), true);
    perform public.semillas_dar(p_dueno, 'plan', v.semillas_mes - v_dado, now() + interval '60 days', v_base || v.plan, true);
  end if;
end $$;
revoke execute on function public.semillas_plan_del_mes(uuid) from public, anon, authenticated;
grant execute on function public.semillas_plan_del_mes(uuid) to service_role;

drop function if exists public.semillas_reservar(uuid, text, numeric, text);
create or replace function public.semillas_reservar(p_dueno uuid, p_servicio text, p_cantidad numeric, p_clave text, p_nodo text default null, p_simulada boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_reserva public.semillas_reservas; v_falta numeric := round(p_cantidad, 2); v_toma numeric; l record; t record; v_usado numeric;
begin
  if p_servicio is null or p_servicio not in ('almacen', 'neurona-virtual', 'contenedor', 'nodo-virtual', 'refuerzo', 'ia', 'abrir', 'vpn') then raise exception 'servicio desconocido'; end if;
  if v_falta is null or v_falta <= 0 then raise exception 'la cantidad tiene que ser mayor que cero'; end if;
  perform public.semillas_turno(p_dueno);
  select * into v_reserva from public.semillas_reservas where dueno = p_dueno and clave = p_clave;
  if found then
    if v_reserva.servicio <> p_servicio or v_reserva.reservado <> v_falta or v_reserva.simulada <> p_simulada
      or v_reserva.nodo is distinct from p_nodo then raise exception 'esa clave ya se usó para otra reserva'; end if;
    return v_reserva.id;
  end if;
  if p_simulada then
    if not public.semillas_es_prueba(p_dueno) then raise exception 'esa cuenta no es de prueba'; end if;
  elsif not (select encendidas from public.semillas_ajustes) then raise exception 'las Semillas todavía no se pueden gastar'; end if;

  -- Los límites son de la persona: cuentan por separado lo simulado y lo real.
  for t in select * from public.semillas_topes where dueno = p_dueno and ambito in ('todo', p_servicio) loop
    select coalesce(sum(coalesce(gastado, reservado)), 0) into v_usado from public.semillas_reservas
      where dueno = p_dueno and simulada = p_simulada and (t.ambito = 'todo' or servicio = t.ambito)
        and creada >= date_trunc(case t.periodo when 'dia' then 'day' else 'month' end, now() at time zone 'utc') at time zone 'utc';
    if v_usado + v_falta > t.tope then raise exception 'pasa del límite de gasto (% por %)', t.tope, t.periodo; end if;
  end loop;

  insert into public.semillas_reservas (dueno, clave, servicio, reservado, nodo, simulada)
    values (p_dueno, p_clave, p_servicio, v_falta, p_nodo, p_simulada) returning * into v_reserva;
  for l in select id, restante from public.semillas_lotes
    where dueno = p_dueno and simulada = p_simulada and restante > 0 and (caduca is null or caduca > now())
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
revoke execute on function public.semillas_reservar(uuid, text, numeric, text, text, boolean) from public, anon, authenticated;
grant execute on function public.semillas_reservar(uuid, text, numeric, text, text, boolean) to service_role;

-- 3. Lo que hace la persona ------------------------------------------------------------------------------------------
create or replace function public.semillas_mi_cartera() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid(); v_prueba boolean;
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  v_prueba := public.semillas_es_prueba(v_yo);
  perform public.semillas_plan_del_mes(v_yo);
  return jsonb_build_object(
    'encendidas', (select encendidas from public.semillas_ajustes),
    'prueba', v_prueba,
    'saldo', (select coalesce(sum(restante), 0) from public.semillas_lotes where dueno = v_yo and simulada = v_prueba and (caduca is null or caduca > now())),
    'plan', (select plan from public.semillas_contratos where dueno = v_yo),
    'planes', (select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'semillasMes', semillas_mes, 'usd', public.semillas_precio(id)) order by semillas_mes)
      from public.semillas_planes where activo),
    'precioSemilla', public.semillas_precio('suelta'),
    'tarifa', public.semillas_tarifa(),
    'cafe', jsonb_build_object('tope', (select tope_cafe_mes from public.semillas_ajustes), 'usado', public.semillas_cafe_del_mes(v_yo, v_prueba)),
    'gastoHoy', (select coalesce(sum(coalesce(gastado, reservado)), 0) from public.semillas_reservas where dueno = v_yo and simulada = v_prueba
      and creada >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'),
    'gastoMes', (select coalesce(jsonb_object_agg(servicio, total), '{}') from (select servicio, sum(coalesce(gastado, reservado)) total from public.semillas_reservas
      where dueno = v_yo and simulada = v_prueba and creada >= date_trunc('month', now() at time zone 'utc') at time zone 'utc' group by servicio) s),
    'lotes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'origen', origen, 'restante', restante, 'caduca', caduca) order by caduca nulls last, creado, id), '[]')
      from public.semillas_lotes where dueno = v_yo and simulada = v_prueba and restante > 0 and (caduca is null or caduca > now())),
    'topes', (select coalesce(jsonb_agg(jsonb_build_object('ambito', ambito, 'periodo', periodo, 'tope', tope) order by ambito, periodo), '[]') from public.semillas_topes where dueno = v_yo),
    'compras', (select coalesce(jsonb_agg(jsonb_build_object('concepto', concepto, 'semillas', semillas, 'usd', usd, 'simulada', simulada, 'creada', creada) order by creada desc), '[]')
      from (select * from public.semillas_compras where dueno = v_yo and simulada = v_prueba order by creada desc limit 20) c),
    'gastos', (select coalesce(jsonb_agg(jsonb_build_object('servicio', servicio, 'nodo', nodo, 'reservado', reservado, 'gastado', gastado, 'creada', creada) order by creada desc), '[]')
      from (select * from public.semillas_reservas where dueno = v_yo and simulada = v_prueba order by creada desc limit 50) r)
  );
end $$;
revoke execute on function public.semillas_mi_cartera() from public, anon;
grant execute on function public.semillas_mi_cartera() to authenticated;

-- Comprar. Hoy solo existe la compra simulada de las cuentas de prueba: se acredita como pagada y NO se cobra nada.
create or replace function public.semillas_comprar(p_semillas numeric, p_clave text) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid(); v_ya numeric; v_n numeric := round(p_semillas, 2);
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  if not public.semillas_es_prueba(v_yo) then raise exception 'las compras todavía no están disponibles'; end if;
  if v_n is null or v_n < 1 or v_n > 100000 then raise exception 'se compran entre 1 y 100.000 Semillas'; end if;
  if p_clave is null or p_clave !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'clave no válida'; end if;
  perform public.semillas_turno(v_yo);
  select semillas into v_ya from public.semillas_compras where dueno = v_yo and clave = 'suelta:' || p_clave;
  if found then
    if v_ya <> v_n then raise exception 'esa clave ya se usó para otra compra'; end if;
    return v_ya;
  end if;
  insert into public.semillas_compras (dueno, clave, concepto, semillas, usd, simulada)
    values (v_yo, 'suelta:' || p_clave, 'suelta', v_n, round(v_n * public.semillas_precio('suelta'), 2), true);
  perform public.semillas_dar(v_yo, 'comprada', v_n, null, 'compra:' || p_clave, true);
  return v_n;
end $$;
revoke execute on function public.semillas_comprar(numeric, text) from public, anon;
grant execute on function public.semillas_comprar(numeric, text) to authenticated;

-- Contratar o cambiar de plan; null lo deja. También solo para cuentas de prueba, sin cobro.
create or replace function public.semillas_contratar(p_plan text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  perform public.semillas_turno(v_yo);
  if p_plan is null then delete from public.semillas_contratos where dueno = v_yo; return; end if;
  if not public.semillas_es_prueba(v_yo) then raise exception 'los planes todavía no están disponibles'; end if;
  if not exists (select 1 from public.semillas_planes where id = p_plan and activo) then raise exception 'ese plan no existe'; end if;
  insert into public.semillas_contratos (dueno, plan, simulado) values (v_yo, p_plan, true)
    on conflict (dueno) do update set plan = excluded.plan, simulado = excluded.simulado, desde = now();
  perform public.semillas_plan_del_mes(v_yo);
end $$;
revoke execute on function public.semillas_contratar(text) from public, anon;
grant execute on function public.semillas_contratar(text) to authenticated;

-- Todo lo que llega del Café en un mes (por recetas y por Granos) comparte el mismo tope.
create or replace function public.semillas_cafe_del_mes(p_dueno uuid, p_simulado boolean) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cantidad), 0) from public.semillas_lotes where dueno = p_dueno and simulada = p_simulado
    and (clave like 'cafe:' || to_char(now() at time zone 'utc', 'YYYY-MM') || ':%' or clave like 'granos:' || to_char(now() at time zone 'utc', 'YYYY-MM') || ':%')
$$;
revoke execute on function public.semillas_cafe_del_mes(uuid, boolean) from public, anon, authenticated;
grant execute on function public.semillas_cafe_del_mes(uuid, boolean) to service_role;

-- Mis Granos y a cuánto se cambian hoy (`grain_types.seeds_per_100g`).
create or replace function public.semillas_mis_granos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := auth.uid(); v_prueba boolean; v_granos jsonb;
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  v_prueba := public.semillas_es_prueba(v_yo);
  select to_jsonb(w.granos) into v_granos from public.wallets w where w.user_id = v_yo;
  return jsonb_build_object('disponible', v_prueba or (select encendidas and cambio_granos from public.semillas_ajustes), 'simulado', v_prueba,
    'granos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id::text, 'nombre', g.name, 'por100g', g.seeds_per_100g,
      'gramos', greatest(0, coalesce((v_granos->>g.id::text)::numeric, (v_granos->>g.name)::numeric, (v_granos->>lower(g.name))::numeric, 0)
        - (select coalesce(sum(c.gramos), 0) from public.semillas_cambios c where c.dueno = v_yo and c.simulado and v_prueba and c.grano = g.id::text))) order by g.name), '[]')
      from public.grain_types g where g.seeds_per_100g > 0));
end $$;
revoke execute on function public.semillas_mis_granos() from public, anon;
grant execute on function public.semillas_mis_granos() to authenticated;

-- Cambia Granos por Semillas. En una cuenta de prueba NO se descuentan de la cartera del Café: se recuerda lo cambiado.
create or replace function public.semillas_cambiar_granos(p_grano text, p_gramos numeric, p_clave text) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid(); v_prueba boolean; v_g numeric := round(p_gramos, 2); v jsonb; v_n numeric; v_ya record; v_llave text; v_mes text := to_char(now() at time zone 'utc', 'YYYY-MM');
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  if v_g is null or v_g <= 0 then raise exception 'los gramos tienen que ser más que cero'; end if;
  if p_clave is null or p_clave !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'clave no válida'; end if;
  v_prueba := public.semillas_es_prueba(v_yo);
  if not v_prueba and not (select encendidas and cambio_granos from public.semillas_ajustes) then raise exception 'el cambio de Granos todavía no está disponible'; end if;
  perform public.semillas_turno(v_yo);
  select * into v_ya from public.semillas_cambios where dueno = v_yo and clave = p_clave;
  if found then
    if v_ya.grano <> p_grano or v_ya.gramos <> v_g then raise exception 'esa clave ya se usó para otro cambio'; end if;
    return v_ya.semillas;
  end if;
  perform 1 from public.wallets where user_id = v_yo for update;
  select x into v from jsonb_array_elements(public.semillas_mis_granos()->'granos') x where x->>'id' = p_grano;
  if v is null then raise exception 'ese grano no existe'; end if;
  if (v->>'gramos')::numeric < v_g then raise exception 'no tienes tantos Granos'; end if;
  v_n := round(v_g / 100 * (v->>'por100g')::numeric, 2);
  if v_n <= 0 then raise exception 'son muy pocos Granos para una Semilla'; end if;
  if public.semillas_cafe_del_mes(v_yo, v_prueba) + v_n > (select tope_cafe_mes from public.semillas_ajustes) then
    raise exception 'pasa del máximo mensual de Semillas del Café (%)', (select tope_cafe_mes from public.semillas_ajustes);
  end if;
  if not v_prueba then
    -- La cartera del Café guarda cada grano por su id, su nombre o su nombre en minúsculas.
    select k into v_llave from public.wallets w, jsonb_object_keys(to_jsonb(w.granos)) k where w.user_id = v_yo
      and k in (p_grano, v->>'nombre', lower(v->>'nombre')) order by (k = p_grano) desc, (k = v->>'nombre') desc limit 1;
    update public.wallets set granos = jsonb_set(granos, array[v_llave], to_jsonb((granos->>v_llave)::numeric - v_g)), updated_at = now() where user_id = v_yo;
  end if;
  insert into public.semillas_cambios (dueno, clave, grano, gramos, por_100g, semillas, simulado)
    values (v_yo, p_clave, p_grano, v_g, (v->>'por100g')::numeric, v_n, v_prueba);
  perform public.semillas_dar(v_yo, 'ganada', v_n, now() + interval '12 months', 'granos:' || v_mes || ':' || p_clave, v_prueba);
  return v_n;
end $$;
revoke execute on function public.semillas_cambiar_granos(text, numeric, text) from public, anon;
grant execute on function public.semillas_cambiar_granos(text, numeric, text) to authenticated;

-- La de recetas, igual que antes salvo que comparte el tope con los Granos.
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
  v_nuevo := least(v_ganado - v_traido, (select tope_cafe_mes from public.semillas_ajustes) - public.semillas_cafe_del_mes(v_yo, false));
  if v_nuevo <= 0 then return 0; end if;
  perform public.semillas_dar(v_yo, 'ganada', v_nuevo, now() + interval '12 months', v_base || gen_random_uuid());
  return v_nuevo;
end $$;
revoke execute on function public.semillas_traer_cafe() from public, anon;
grant execute on function public.semillas_traer_cafe() to authenticated;

-- Nodos que esta cuenta puede usar. Los de prueba solo los ven las cuentas de prueba.
create or replace function public.starseed_mis_nodos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := auth.uid(); v_prueba boolean;
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  v_prueba := public.semillas_es_prueba(v_yo);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'nombre', n.nombre, 'pais', n.pais, 'region', n.region, 'url', n.url, 'prueba', n.prueba,
      'capacidad', n.capacidad, 'visto', n.visto, 'topeDia', p.tope_dia) order by n.nombre), '[]')
    from public.starseed_nodos n left join public.starseed_permisos p on p.nodo = n.id and p.dueno = v_yo
    where n.activo and (case when n.prueba then v_prueba else (select encendidas from public.semillas_ajustes) end));
end $$;
revoke execute on function public.starseed_mis_nodos() from public, anon;
grant execute on function public.starseed_mis_nodos() to authenticated;

-- p_tope_dia null = dejar de autorizar el nodo.
create or replace function public.starseed_autorizar_nodo(p_nodo text, p_tope_dia numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'hay que iniciar sesión'; end if;
  perform public.semillas_turno(v_yo);
  if p_tope_dia is null then delete from public.starseed_permisos where dueno = v_yo and nodo = p_nodo; return; end if;
  if not exists (select 1 from public.starseed_nodos where id = p_nodo and activo and (not prueba or public.semillas_es_prueba(v_yo))) then
    raise exception 'ese nodo no está disponible para esta cuenta';
  end if;
  insert into public.starseed_permisos (dueno, nodo, tope_dia) values (v_yo, p_nodo, p_tope_dia)
    on conflict (dueno, nodo) do update set tope_dia = excluded.tope_dia;
end $$;
revoke execute on function public.starseed_autorizar_nodo(text, numeric) from public, anon;
grant execute on function public.starseed_autorizar_nodo(text, numeric) to authenticated;

-- 4. Lo que hace un nodo ---------------------------------------------------------------------------------------------
-- El nodo NO lleva la clave de servicio: se identifica con su propia llave (256 bits al azar; aquí solo su huella).
-- Por eso estas funciones se abren a `anon`: sin la llave correcta no hacen nada.
create or replace function public.starseed_nodo_de(p_nodo text, p_llave text) returns public.starseed_nodos
language plpgsql stable security definer set search_path = '' as $$
declare v public.starseed_nodos;
begin
  select * into v from public.starseed_nodos where id = p_nodo and activo and length(p_llave) >= 32
    and huella = encode(sha256(convert_to(p_llave, 'UTF8')), 'hex');
  if not found then raise exception 'nodo no reconocido' using errcode = '28000'; end if;
  return v;
end $$;
revoke execute on function public.starseed_nodo_de(text, text) from public, anon, authenticated;
grant execute on function public.starseed_nodo_de(text, text) to service_role;

create or replace function public.nodo_latido(p_nodo text, p_llave text, p_capacidad jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.starseed_nodos := public.starseed_nodo_de(p_nodo, p_llave);
begin
  if pg_column_size(p_capacidad) > 8192 then raise exception 'capacidad demasiado larga'; end if;
  update public.starseed_nodos set capacidad = coalesce(p_capacidad, '{}'), visto = now() where id = v.id;
  return public.semillas_tarifa();
end $$;
revoke execute on function public.nodo_latido(text, text, jsonb) from public;
grant execute on function public.nodo_latido(text, text, jsonb) to anon;

create or replace function public.nodo_cuenta(p_nodo text, p_llave text, p_cuenta uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.starseed_nodos := public.starseed_nodo_de(p_nodo, p_llave); v_tope numeric;
begin
  select tope_dia into v_tope from public.starseed_permisos where dueno = p_cuenta and nodo = v.id;
  if v_tope is null or (v.prueba and not public.semillas_es_prueba(p_cuenta)) then return jsonb_build_object('permitida', false); end if;
  perform public.semillas_plan_del_mes(p_cuenta);
  return jsonb_build_object('permitida', true, 'topeDia', v_tope, 'simulada', v.prueba,
    'saldo', (select coalesce(sum(restante), 0) from public.semillas_lotes where dueno = p_cuenta and simulada = v.prueba and (caduca is null or caduca > now())));
end $$;
revoke execute on function public.nodo_cuenta(text, text, uuid) from public;
grant execute on function public.nodo_cuenta(text, text, uuid) to anon;

create or replace function public.nodo_reservar(p_nodo text, p_llave text, p_cuenta uuid, p_servicio text, p_cantidad numeric, p_clave text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.starseed_nodos := public.starseed_nodo_de(p_nodo, p_llave); v_tope numeric; v_usado numeric; v_clave text := v.id || ':' || p_clave;
begin
  perform public.semillas_turno(p_cuenta);
  select tope_dia into v_tope from public.starseed_permisos where dueno = p_cuenta and nodo = v.id;
  if v_tope is null then raise exception 'esa cuenta no ha autorizado este nodo'; end if;
  perform public.semillas_plan_del_mes(p_cuenta);
  if not exists (select 1 from public.semillas_reservas where dueno = p_cuenta and clave = v_clave) then
    select coalesce(sum(coalesce(gastado, reservado)), 0) into v_usado from public.semillas_reservas
      where dueno = p_cuenta and nodo = v.id and creada >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    if v_usado + p_cantidad > v_tope then raise exception 'pasa del límite de gasto de este nodo (% por dia)', v_tope; end if;
  end if;
  return public.semillas_reservar(p_cuenta, p_servicio, p_cantidad, v_clave, v.id, v.prueba);
end $$;
revoke execute on function public.nodo_reservar(text, text, uuid, text, numeric, text) from public;
grant execute on function public.nodo_reservar(text, text, uuid, text, numeric, text) to anon;

create or replace function public.nodo_liquidar(p_nodo text, p_llave text, p_reserva uuid, p_real numeric) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v public.starseed_nodos := public.starseed_nodo_de(p_nodo, p_llave);
begin
  if not exists (select 1 from public.semillas_reservas where id = p_reserva and nodo = v.id) then raise exception 'esa reserva no es de este nodo'; end if;
  return public.semillas_liquidar(p_reserva, p_real);
end $$;
revoke execute on function public.nodo_liquidar(text, text, uuid, numeric) from public;
grant execute on function public.nodo_liquidar(text, text, uuid, numeric) to anon;

-- Lo que quedó apartado por este nodo y nadie cerró (tras un corte): el nodo lo compara con lo suyo y lo liquida.
create or replace function public.nodo_abiertas(p_nodo text, p_llave text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.starseed_nodos := public.starseed_nodo_de(p_nodo, p_llave);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('reserva', id, 'creada', creada)), '[]') from public.semillas_reservas where nodo = v.id and cerrada is null);
end $$;
revoke execute on function public.nodo_abiertas(text, text) from public;
grant execute on function public.nodo_abiertas(text, text) to anon;
