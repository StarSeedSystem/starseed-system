-- HUB0102B · 2027-01-02 · Peticiones del Hub visibles para los demás y Semillas al confirmar la ayuda.
-- Decisión de Maggasukha (02-01-2027): las Semillas se entregan cuando quien publicó la petición confirma la ayuda.
-- No enciende nada: con `semillas_ajustes.encendidas = false` las ayudas se confirman y quedan pendientes de entregar.
-- La cantidad se calcula AL ENTREGAR, así que se puede ajustar antes de encender. Ni votos, ni alcance, ni reputación.

create table if not exists public.hub_ajustes (
  unica boolean primary key default true check (unica),
  semillas_por_ayuda numeric(14,2) not null default 10 check (semillas_por_ayuda > 0),
  -- Cantidades aprobadas por Maggasukha (02-01-2027). Tope: freno a dos cuentas que se confirman entre sí. Lo que no cabe espera al mes siguiente.
  tope_mes numeric(14,2) not null default 150 check (tope_mes >= 0)
);
insert into public.hub_ajustes (unica) values (true) on conflict do nothing;

create table if not exists public.hub_solicitudes (
  id text primary key check (id ~ '^rec-[A-Za-z0-9-]{1,80}$'),
  autor uuid not null references auth.users(id) on delete cascade,
  firma text not null check (char_length(firma) between 1 and 60),
  datos jsonb not null,
  abierta boolean not null default true,
  creada timestamptz not null default now()
);
create index if not exists hub_solicitudes_abiertas on public.hub_solicitudes (creada desc) where abierta;
create index if not exists hub_solicitudes_autor on public.hub_solicitudes (autor);

create table if not exists public.hub_ayudas (
  id uuid primary key default gen_random_uuid(),
  solicitud text not null references public.hub_solicitudes(id) on delete cascade,
  persona uuid not null references auth.users(id) on delete cascade,
  firma text not null check (char_length(firma) between 1 and 60),
  papel text not null default '' check (char_length(papel) <= 80),
  estado text not null default 'apuntada' check (estado in ('apuntada', 'terminada', 'confirmada')),
  creada timestamptz not null default now(),
  confirmada_en timestamptz,
  lote uuid,
  entregada_en timestamptz,
  unique (solicitud, persona),
  check ((estado = 'confirmada') = (confirmada_en is not null)),
  check ((lote is null) = (entregada_en is null)),
  check (lote is null or estado = 'confirmada')
);
create index if not exists hub_ayudas_persona on public.hub_ayudas (persona);

alter table public.hub_ajustes enable row level security;
alter table public.hub_solicitudes enable row level security;
alter table public.hub_ayudas enable row level security;
-- Sin políticas ni permisos: solo se entra por las funciones de abajo.
revoke all on public.hub_ajustes, public.hub_solicitudes, public.hub_ayudas from public, anon, authenticated;

create or replace function public.hub_yo() returns uuid
language plpgsql stable set search_path = '' as $$
declare v_yo uuid := auth.uid();
begin
  if v_yo is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'hay que iniciar sesión'; end if;
  return v_yo;
end $$;
revoke execute on function public.hub_yo() from public, anon, authenticated;

-- Publica (o corrige) una petición propia. Solo se guardan los campos conocidos.
create or replace function public.hub_publicar(p_id text, p_firma text, p_datos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := public.hub_yo(); v_datos jsonb; v_autor uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('hub:' || v_yo::text, 0));
  if char_length(btrim(coalesce(p_datos ->> 'title', ''))) not between 1 and 160 then raise exception 'el título tiene que tener entre 1 y 160 letras'; end if;
  if char_length(btrim(coalesce(p_datos ->> 'description', ''))) not between 1 and 4000 then raise exception 'la descripción tiene que tener entre 1 y 4000 letras'; end if;
  if coalesce(p_datos ->> 'urgency', '') not in ('Crítico', 'Alto', 'Medio', 'Bajo') then raise exception 'urgencia desconocida'; end if;
  if coalesce(p_datos ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'la fecha no es válida'; end if;
  v_datos := jsonb_build_object(
    'title', btrim(p_datos ->> 'title'), 'description', btrim(p_datos ->> 'description'), 'urgency', p_datos ->> 'urgency',
    'date', p_datos ->> 'date', 'source', left(coalesce(p_datos ->> 'source', ''), 60), 'potentialBadge', left(coalesce(p_datos ->> 'potentialBadge', ''), 60),
    'tags', (select coalesce(jsonb_agg(left(t, 40)), '[]') from (select t from jsonb_array_elements_text(
      case when jsonb_typeof(p_datos -> 'tags') = 'array' then p_datos -> 'tags' else '[]'::jsonb end) t limit 12) x));
  select autor into v_autor from public.hub_solicitudes where id = p_id;
  if found then
    if v_autor <> v_yo then raise exception 'esa petición es de otra persona'; end if;
    update public.hub_solicitudes set datos = v_datos, firma = btrim(p_firma), abierta = true where id = p_id;
    return;
  end if;
  if (select count(*) from public.hub_solicitudes where autor = v_yo and abierta) >= 30 then raise exception 'tienes 30 peticiones abiertas: cierra alguna antes'; end if;
  insert into public.hub_solicitudes (id, autor, firma, datos) values (p_id, v_yo, btrim(p_firma), v_datos);
end $$;
revoke execute on function public.hub_publicar(text, text, jsonb) from public, anon;
grant execute on function public.hub_publicar(text, text, jsonb) to authenticated;

-- Deja de enseñarse a los demás. Quien ya ayudaba la sigue viendo y aún se le puede confirmar.
create or replace function public.hub_cerrar(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := public.hub_yo();
begin
  update public.hub_solicitudes set abierta = false where id = p_id and autor = v_yo;
  if not found then raise exception 'esa petición no es tuya'; end if;
end $$;
revoke execute on function public.hub_cerrar(text) from public, anon;
grant execute on function public.hub_cerrar(text) to authenticated;

-- Apuntarse o avisar de que la ayuda está terminada. Nunca deshace una confirmación.
create or replace function public.hub_ayudar(p_id text, p_firma text, p_papel text, p_terminada boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := public.hub_yo(); s public.hub_solicitudes; v_estado text;
begin
  select * into s from public.hub_solicitudes where id = p_id for share;
  if not found then raise exception 'esa petición ya no existe'; end if;
  if s.autor = v_yo then raise exception 'es tu propia petición: la ayuda la confirma otra persona'; end if;
  if not s.abierta and not exists (select 1 from public.hub_ayudas where solicitud = p_id and persona = v_yo) then raise exception 'esa petición ya está cerrada'; end if;
  insert into public.hub_ayudas as a (solicitud, persona, firma, papel, estado)
    values (p_id, v_yo, btrim(p_firma), left(coalesce(p_papel, ''), 80), case when p_terminada then 'terminada' else 'apuntada' end)
    on conflict (solicitud, persona) do update
      set estado = case when a.estado = 'apuntada' and p_terminada then 'terminada' else a.estado end
    returning estado into v_estado;
  return v_estado;
end $$;
revoke execute on function public.hub_ayudar(text, text, text, boolean) from public, anon;
grant execute on function public.hub_ayudar(text, text, text, boolean) to authenticated;

-- Entrega lo confirmado que siga pendiente, sin pasar del tope del mes. Repetirla no entrega dos veces.
create or replace function public.hub_entregar(p_persona uuid) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_cuanto numeric; v_tope numeric; v_mes numeric; v_total numeric := 0; h record;
begin
  if not (select encendidas from public.semillas_ajustes) then return 0; end if;
  perform public.semillas_turno(p_persona);
  select semillas_por_ayuda, tope_mes into v_cuanto, v_tope from public.hub_ajustes;
  select coalesce(sum(l.cantidad), 0) into v_mes from public.hub_ayudas a join public.semillas_lotes l on l.id = a.lote
    where a.persona = p_persona and a.entregada_en >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  for h in select id from public.hub_ayudas where persona = p_persona and estado = 'confirmada' and lote is null order by confirmada_en, id for update loop
    exit when v_mes + v_cuanto > v_tope;
    update public.hub_ayudas set entregada_en = now(),
      lote = public.semillas_dar(p_persona, 'ganada', v_cuanto, now() + interval '12 months', 'hub:' || h.id) where id = h.id;
    v_mes := v_mes + v_cuanto;
    v_total := v_total + v_cuanto;
  end loop;
  return v_total;
end $$;
revoke execute on function public.hub_entregar(uuid) from public, anon, authenticated;

-- Solo quien publicó. `p_si = false`: aún no está; la persona puede seguir y volver a avisar.
create or replace function public.hub_confirmar(p_ayuda uuid, p_si boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := public.hub_yo(); a public.hub_ayudas;
begin
  if p_si is null then raise exception 'falta la respuesta'; end if;
  select y.* into a from public.hub_ayudas y join public.hub_solicitudes s on s.id = y.solicitud
    where y.id = p_ayuda and s.autor = v_yo and y.persona <> v_yo for update of y;
  if not found then raise exception 'solo confirma quien publicó la petición'; end if;
  if a.estado = 'confirmada' then return a.estado; end if;
  if a.estado <> 'terminada' then raise exception 'esa persona todavía no ha avisado de que terminó'; end if;
  if not p_si then
    update public.hub_ayudas set estado = 'apuntada' where id = a.id;
    return 'apuntada';
  end if;
  update public.hub_ayudas set estado = 'confirmada', confirmada_en = now() where id = a.id;
  perform public.hub_entregar(a.persona);
  return 'confirmada';
end $$;
revoke execute on function public.hub_confirmar(uuid, boolean) from public, anon;
grant execute on function public.hub_confirmar(uuid, boolean) to authenticated;

-- Recoge lo confirmado mientras las Semillas estaban apagadas o lo que no cupo en el mes.
create or replace function public.hub_recoger_semillas() returns numeric
language plpgsql security definer set search_path = '' as $$
begin
  return public.hub_entregar(public.hub_yo());
end $$;
revoke execute on function public.hub_recoger_semillas() from public, anon;
grant execute on function public.hub_recoger_semillas() to authenticated;

-- Lo que ve cada persona: las abiertas, las suyas y en las que ayuda. Quién ayuda solo lo ve quien publicó;
-- los demás ven cuántas personas son. No sale ningún identificador de cuenta.
create or replace function public.hub_ver() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_yo uuid := public.hub_yo();
begin
  return jsonb_build_object(
    'solicitudes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'firma', s.firma, 'datos', s.datos, 'abierta', s.abierta, 'mia', s.autor = v_yo,
        'personas', (select count(*) from public.hub_ayudas a where a.solicitud = s.id),
        'miAyuda', (select a.estado from public.hub_ayudas a where a.solicitud = s.id and a.persona = v_yo),
        'ayudas', case when s.autor = v_yo then (select coalesce(jsonb_agg(jsonb_build_object(
            'id', a.id, 'firma', a.firma, 'papel', a.papel, 'estado', a.estado) order by a.creada), '[]')
          from public.hub_ayudas a where a.solicitud = s.id) else '[]'::jsonb end
      ) order by s.creada desc), '[]')
      from (select x.* from public.hub_solicitudes x
        where x.autor = v_yo or exists (select 1 from public.hub_ayudas a where a.solicitud = x.id and a.persona = v_yo)
           or x.id in (select o.id from public.hub_solicitudes o where o.abierta order by o.creada desc limit 200)) s),
    'semillasPorAyuda', (select semillas_por_ayuda from public.hub_ajustes),
    'entregadas', (select coalesce(sum(l.cantidad), 0) from public.hub_ayudas a join public.semillas_lotes l on l.id = a.lote where a.persona = v_yo),
    'porEntregar', (select count(*) from public.hub_ayudas where persona = v_yo and estado = 'confirmada' and lote is null)
  );
end $$;
revoke execute on function public.hub_ver() from public, anon;
grant execute on function public.hub_ver() to authenticated;
