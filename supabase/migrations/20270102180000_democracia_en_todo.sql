-- DEM0102 · Democracia en todo StarSeed: votaciones por niveles, asambleas, avisos a afectados y recursos.
-- Contrato: architecture/democracia-en-todo.md · Reversa: supabase/reversas/20270102180000_democracia_en_todo_rollback.sql
-- Solo AÑADE tablas y funciones nuevas: no cambia ninguna existente. Idempotente.
-- Regla general: nadie escribe en las tablas a mano; todo pasa por funciones que comprueban quién es y qué puede.

-- ─────────────────────────── 1. Quién es quién ───────────────────────────
-- Miembro de un ámbito. Una solicitud de ingreso sin aprobar (role = 'pending') NO es membresía.
create or replace function public.dem_es_miembro(p_kind text, p_ref text, p_uid uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_uid is null then return false; end if;
  if p_kind = 'global' then return true; end if;
  if p_ref is null then return false; end if;
  if p_kind = 'perfil' then return p_ref = p_uid::text; end if;
  if p_kind = 'chat' then
    if p_ref !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then return false; end if;
    return public.is_dm_member(p_ref::uuid, p_uid);
  end if;
  return exists (select 1 from os_memberships m where m.group_slug = p_ref and m.user_id = p_uid and coalesce(m.role, '') <> 'pending')
      or exists (select 1 from os_groups g where g.slug = p_ref and g.owner_id = p_uid)
      or exists (select 1 from os_pages  p where p.slug = p_ref and p.owner_id = p_uid)
      or exists (select 1 from os_events e where e.slug = p_ref and e.owner_id = p_uid);
end $$;

-- Quien cuida el espacio: su dueño o quien administra o modera. En «global» no hay nadie por encima.
create or replace function public.dem_es_gestor(p_kind text, p_ref text, p_uid uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_uid is null or p_ref is null or p_kind in ('global', 'chat') then return false; end if;
  if p_kind = 'perfil' then return p_ref = p_uid::text; end if;
  return exists (select 1 from os_memberships m where m.group_slug = p_ref and m.user_id = p_uid and m.role in ('admin', 'owner', 'moderator', 'moderador'))
      or exists (select 1 from os_groups g where g.slug = p_ref and g.owner_id = p_uid)
      or exists (select 1 from os_pages  p where p.slug = p_ref and p.owner_id = p_uid)
      or exists (select 1 from os_events e where e.slug = p_ref and e.owner_id = p_uid);
end $$;

-- Grupo, página, comunidad y evento comparten la misma llave (su slug): una propuesta de «community» y la página de
-- esa comunidad hablan del mismo espacio, y las listas no deben perder nada por el nombre del tipo.
create or replace function public.dem_mismo_espacio(a_kind text, a_ref text, b_kind text, b_ref text)
returns boolean language sql immutable set search_path = public as $$
  select a_ref is not distinct from b_ref and (a_kind = b_kind or (a_kind in ('group', 'page', 'community', 'event') and b_kind in ('group', 'page', 'community', 'event')));
$$;

-- Las cuentas de un ámbito (sin las pendientes). «global» no se enumera aquí.
create or replace function public.dem_miembros(p_kind text, p_ref text)
returns table (uid uuid) language plpgsql stable security definer set search_path = public as $$
begin
  if p_ref is null or p_kind in ('global', 'perfil') then return; end if;
  if p_kind = 'chat' then
    if p_ref ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then
      return query select m.user_id from os_dm_members m where m.thread_id = p_ref::uuid;
    end if;
    return;
  end if;
  return query
    select m.user_id from os_memberships m where m.group_slug = p_ref and m.user_id is not null and coalesce(m.role, '') <> 'pending'
    union select g.owner_id from os_groups g where g.slug = p_ref and g.owner_id is not null
    union select p.owner_id from os_pages p where p.slug = p_ref and p.owner_id is not null
    union select e.owner_id from os_events e where e.slug = p_ref and e.owner_id is not null;
end $$;

-- ─────────────────────────── 2. Votaciones ───────────────────────────
create table if not exists public.os_votaciones (
  id          uuid primary key default gen_random_uuid(),
  autor       uuid not null references auth.users(id) on delete cascade,
  titulo      text not null check (char_length(titulo) between 1 and 200),
  detalle     text check (detalle is null or char_length(detalle) <= 4000),
  tipo        text not null check (tipo in ('si_no', 'unica', 'multiple', 'ranking', 'puntuacion', 'reparto', 'cuadratica', 'cola', 'turnos')),
  tema        text not null default 'general' check (char_length(tema) <= 40),
  nivel       text not null check (nivel in ('rapida', 'abierta', 'miembros', 'secreta', 'importante')),
  ambito      text not null check (ambito in ('global', 'perfil', 'chat', 'group', 'page', 'community', 'event')),
  ambito_ref  text check (ambito_ref is null or char_length(ambito_ref) <= 200),
  quien       text not null check (quien in ('cuentas', 'miembros')),
  publica     boolean not null default false,
  secreta     boolean not null default false,
  resultados  text not null check (resultados in ('siempre', 'al_votar', 'al_cerrar')),
  max_votos   int  not null default 1 check (max_votos between 1 and 50),
  sugerencias boolean not null default false,
  quorum      int  not null default 0 check (quorum >= 0),
  umbral      int  not null default 50 check (umbral between 1 and 100),
  cierra      timestamptz,
  estado      text not null default 'abierta' check (estado in ('abierta', 'cerrada', 'anulada')),
  proposal_id uuid,
  rev         bigint not null default 0,
  creada      timestamptz not null default now()
);
create index if not exists os_votaciones_ambito_idx on public.os_votaciones (ambito, ambito_ref, creada desc);

create table if not exists public.os_votacion_opciones (
  id          uuid primary key default gen_random_uuid(),
  votacion_id uuid not null references public.os_votaciones(id) on delete cascade,
  texto       text not null check (char_length(texto) between 1 and 200),
  detalle     text check (detalle is null or char_length(detalle) <= 400),
  enlace      text check (enlace is null or (char_length(enlace) <= 600 and enlace ~ '^(https://|/[^/\\])')),
  imagen      text check (imagen is null or (char_length(imagen) <= 600 and imagen ~ '^https://')),
  cupo        int check (cupo is null or cupo between 1 and 100000),
  estado      text not null default 'activa' check (estado in ('activa', 'sonando', 'hecha', 'retirada')),
  autor       uuid,
  orden       int not null default 0
);
create index if not exists os_votacion_opciones_v_idx on public.os_votacion_opciones (votacion_id, orden);

-- Voto con nombre: una fila por cuenta, se puede cambiar. Voto secreto: aquí solo queda QUE votó, nunca qué.
create table if not exists public.os_votacion_votos (
  votacion_id uuid not null references public.os_votaciones(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  contenido   jsonb,
  primary key (votacion_id, user_id)
);
-- La papeleta secreta va suelta: sin cuenta, sin hora. «huella» = sha256 del comprobante que guarda quien votó.
create table if not exists public.os_votacion_papeletas (
  huella      text primary key check (huella ~ '^[0-9a-f]{64}$'),
  votacion_id uuid not null references public.os_votaciones(id) on delete cascade,
  contenido   jsonb not null
);
create index if not exists os_votacion_papeletas_v_idx on public.os_votacion_papeletas (votacion_id);

create or replace function public.dem_ve_votacion(p_ambito text, p_ref text, p_publica boolean, p_autor uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_publica or (p_uid is not null and (p_autor = p_uid or public.dem_es_miembro(p_ambito, p_ref, p_uid)));
$$;

-- Las que usan las reglas de lectura: solo responden por quien pregunta, nunca por otra persona.
create or replace function public.dem_soy_miembro(p_kind text, p_ref text)
returns boolean language sql stable security definer set search_path = public as $$ select public.dem_es_miembro(p_kind, p_ref, auth.uid()); $$;
create or replace function public.dem_veo_votacion(p_ambito text, p_ref text, p_publica boolean, p_autor uuid)
returns boolean language sql stable security definer set search_path = public as $$ select public.dem_ve_votacion(p_ambito, p_ref, p_publica, p_autor, auth.uid()); $$;

alter table public.os_votaciones enable row level security;
alter table public.os_votacion_opciones enable row level security;
alter table public.os_votacion_votos enable row level security;
alter table public.os_votacion_papeletas enable row level security;
revoke all on public.os_votaciones, public.os_votacion_opciones, public.os_votacion_votos, public.os_votacion_papeletas from public, anon, authenticated;
grant select on public.os_votaciones to authenticated;   -- la cabecera, para el tiempo real; los votos, jamás
drop policy if exists os_votaciones_ver on public.os_votaciones;
create policy os_votaciones_ver on public.os_votaciones for select to authenticated
  using (public.dem_veo_votacion(ambito, ambito_ref, publica, autor));

-- Crear. El nivel manda: el servidor impone sus garantías aunque el cliente pida otra cosa.
create or replace function public.votacion_crear(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  yo uuid := auth.uid(); v os_votaciones; o jsonb; n int := 0; dura interval;
begin
  if yo is null then raise exception 'Inicia sesión para abrir una votación.'; end if;
  v.id := gen_random_uuid(); v.autor := yo;
  v.titulo := left(btrim(coalesce(p->>'titulo', '')), 200);
  if v.titulo = '' then raise exception 'Escribe la pregunta.'; end if;
  v.detalle := nullif(left(btrim(coalesce(p->>'detalle', '')), 4000), '');
  v.tipo := coalesce(p->>'tipo', 'unica'); v.tema := left(coalesce(nullif(p->>'tema', ''), 'general'), 40);
  v.nivel := coalesce(p->>'nivel', 'rapida'); v.ambito := coalesce(p->>'ambito', 'global');
  v.ambito_ref := case when v.ambito = 'perfil' then yo::text when v.ambito = 'global' then null else nullif(btrim(p->>'ambito_ref'), '') end;
  if v.ambito not in ('global', 'perfil') and not dem_es_miembro(v.ambito, v.ambito_ref, yo) then
    raise exception 'Solo quien forma parte de este espacio puede abrir una votación en él.';
  end if;
  v.quien := case when v.ambito = 'chat' then 'miembros' when v.nivel = 'abierta' or v.ambito in ('global', 'perfil') then 'cuentas' else 'miembros' end;
  if v.nivel in ('miembros', 'importante') and v.quien <> 'miembros' then
    raise exception 'Este nivel necesita un grupo, una página o un chat: así se sabe quién puede votar.';
  end if;
  if v.nivel = 'abierta' and v.ambito = 'chat' then raise exception 'En un chat votan solo las personas del chat.'; end if;
  v.publica := v.ambito <> 'chat' and (v.quien = 'cuentas' or coalesce((p->>'publica')::boolean, false));
  v.secreta := v.nivel = 'secreta' or (v.nivel = 'importante' and coalesce((p->>'secreta')::boolean, false));
  v.resultados := case when v.secreta or v.nivel = 'importante' then 'al_cerrar' else coalesce(nullif(p->>'resultados', ''), 'siempre') end;
  if v.secreta and v.tipo in ('cola', 'turnos') then raise exception 'Una lista en directo o un reparto de turnos no puede ser secreto.'; end if;
  if v.tipo in ('cola', 'turnos') then v.resultados := 'siempre'; end if;
  v.max_votos := case when v.tipo in ('multiple', 'cola', 'turnos') then least(50, greatest(1, coalesce((p->>'max_votos')::int, case when v.tipo = 'turnos' then 1 else 50 end))) else 1 end;
  v.sugerencias := v.tipo in ('unica', 'multiple', 'cola') and not v.secreta and coalesce((p->>'sugerencias')::boolean, v.tipo = 'cola');
  v.quorum := greatest(case when v.nivel = 'importante' then 2 else 0 end, coalesce((p->>'quorum')::int, 0));
  v.umbral := greatest(case when v.nivel = 'importante' then 60 else 1 end, least(100, coalesce((p->>'umbral')::int, 50)));
  v.cierra := nullif(p->>'cierra', '')::timestamptz;
  if v.cierra is not null and v.cierra <= now() then raise exception 'El cierre tiene que ser más tarde que ahora.'; end if;
  if v.nivel in ('secreta', 'importante') and v.cierra is null then raise exception 'Este nivel necesita fecha de cierre.'; end if;
  dura := coalesce(v.cierra - now(), interval '0');
  if v.nivel = 'importante' and dura < interval '47 hours 55 minutes' then raise exception 'Una decisión importante se debate al menos 48 horas.'; end if;
  if v.cierra > now() + interval '1 year' then raise exception 'El cierre no puede pasar de un año.'; end if;
  v.proposal_id := nullif(p->>'proposal_id', '')::uuid;
  if (select count(*) from os_votaciones x where x.autor = yo and x.creada > now() - interval '1 hour') >= 40 then
    raise exception 'Has abierto muchas votaciones en la última hora. Espera un poco.';
  end if;
  insert into os_votaciones (id, autor, titulo, detalle, tipo, tema, nivel, ambito, ambito_ref, quien, publica, secreta, resultados, max_votos, sugerencias, quorum, umbral, cierra, proposal_id)
  values (v.id, yo, v.titulo, v.detalle, v.tipo, v.tema, v.nivel, v.ambito, v.ambito_ref, v.quien, v.publica, v.secreta, v.resultados, v.max_votos, v.sugerencias, v.quorum, v.umbral, v.cierra, v.proposal_id);
  if v.tipo = 'si_no' then
    insert into os_votacion_opciones (votacion_id, texto, orden, autor) values (v.id, 'A favor', 0, yo), (v.id, 'En contra', 1, yo), (v.id, 'Abstención', 2, yo);
  else
    for o in select value from jsonb_array_elements(case when jsonb_typeof(p->'opciones') = 'array' then p->'opciones' else '[]' end) loop
      continue when btrim(coalesce(o->>'texto', '')) = '';
      if n >= 60 then raise exception 'Caben 60 opciones como mucho.'; end if;
      insert into os_votacion_opciones (votacion_id, texto, detalle, enlace, imagen, cupo, orden, autor)
      values (v.id, left(btrim(o->>'texto'), 200), nullif(left(btrim(o->>'detalle'), 400), ''), nullif(btrim(o->>'enlace'), ''), nullif(btrim(o->>'imagen'), ''),
              case when v.tipo = 'turnos' then coalesce((o->>'cupo')::int, 1) end, n, yo);
      n := n + 1;
    end loop;
    if n < 2 and not v.sugerencias then raise exception 'Hacen falta al menos dos opciones.'; end if;
    if v.tipo = 'turnos' and n < 1 then raise exception 'Añade al menos un turno.'; end if;
  end if;
  return v.id;
end $$;

-- Ver: una sola lectura con todo lo que esa persona puede ver, y nada más.
create or replace function public.votacion_ver(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare yo uuid := auth.uid(); v os_votaciones; abierta boolean; mio jsonb; ya boolean; ver boolean; ops jsonb; part int; censo int; gestor boolean;
begin
  select * into v from os_votaciones where id = p_id;
  if not found or not dem_ve_votacion(v.ambito, v.ambito_ref, v.publica, v.autor, yo) then return null; end if;
  abierta := v.estado = 'abierta' and (v.cierra is null or v.cierra > now());
  select true, x.contenido into ya, mio from os_votacion_votos x where x.votacion_id = v.id and x.user_id = yo;
  ya := coalesce(ya, false);
  gestor := yo is not null and (v.autor = yo or dem_es_gestor(v.ambito, v.ambito_ref, yo));
  ver := not abierta or v.resultados = 'siempre' or (v.resultados = 'al_votar' and ya);
  select count(*) into part from os_votacion_votos x where x.votacion_id = v.id;
  if v.quien = 'miembros' then select count(*) into censo from dem_miembros(v.ambito, v.ambito_ref); end if;
  with b as (
    select contenido from os_votacion_votos where votacion_id = v.id and not v.secreta
    union all select contenido from os_votacion_papeletas where votacion_id = v.id and v.secreta
  ), r as (
    select e.key::uuid as opcion, sum(e.value::text::numeric) as suma, count(*) as votos
    from b, jsonb_each(b.contenido) e group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'texto', o.texto, 'detalle', o.detalle, 'enlace', o.enlace, 'imagen', o.imagen,
           'cupo', o.cupo, 'estado', o.estado, 'mia', o.autor = yo and v.tipo <> 'si_no', 'orden', o.orden,
           'suma', case when ver then coalesce(r.suma, 0) end, 'votos', case when ver then coalesce(r.votos, 0) end) order by o.orden, o.id), '[]')
    into ops from os_votacion_opciones o left join r on r.opcion = o.id where o.votacion_id = v.id and o.estado <> 'retirada';
  return to_jsonb(v) || jsonb_build_object('abierta', abierta, 'opciones', ops, 'participantes', part, 'censo', censo, 'mi_voto', mio, 'ya_vote', ya,
    'puedo_votar', abierta and yo is not null and (v.quien = 'cuentas' or dem_es_miembro(v.ambito, v.ambito_ref, yo)) and not (v.secreta and ya),
    'puedo_gestionar', gestor, 'con_cuenta', yo is not null, 'resultados_visibles', ver);
end $$;

create or replace function public.votaciones_de(p_ambito text, p_ref text, p_limite int default 20)
returns setof uuid language sql stable security definer set search_path = public as $$
  select v.id from os_votaciones v
  where dem_mismo_espacio(v.ambito, v.ambito_ref, p_ambito, p_ref) and v.estado <> 'anulada'
    and dem_ve_votacion(v.ambito, v.ambito_ref, v.publica, v.autor, auth.uid())
  order by (v.estado = 'abierta' and (v.cierra is null or v.cierra > now())) desc, v.creada desc
  limit least(greatest(coalesce(p_limite, 20), 1), 60);
$$;

-- Las que esperan el voto de quien pregunta, de todos sus espacios (para su propio tablero).
create or replace function public.votaciones_mias(p_limite int default 12)
returns setof uuid language sql stable security definer set search_path = public as $$
  select v.id from os_votaciones v
  where auth.uid() is not null and v.estado = 'abierta' and (v.cierra is null or v.cierra > now()) and v.creada > now() - interval '180 days'
    and (v.autor = auth.uid() or (v.ambito <> 'global' and dem_es_miembro(v.ambito, v.ambito_ref, auth.uid())) or v.ambito = 'global')
  order by exists (select 1 from os_votacion_votos x where x.votacion_id = v.id and x.user_id = auth.uid()), v.cierra nulls last, v.creada desc
  limit least(greatest(coalesce(p_limite, 12), 1), 40);
$$;

-- Votar. p_voto = { "<opción>": número }. El número depende del tipo y el servidor lo comprueba entero.
create or replace function public.votacion_votar(p_id uuid, p_voto jsonb, p_huella text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); v os_votaciones; n int; malas int; total numeric; vivas int; limpio jsonb; r record;
begin
  if yo is null then raise exception 'Inicia sesión para votar.'; end if;
  select * into v from os_votaciones where id = p_id for update;
  if not found or not dem_ve_votacion(v.ambito, v.ambito_ref, v.publica, v.autor, yo) then raise exception 'Esta votación no existe o no es para ti.'; end if;
  if v.estado <> 'abierta' or (v.cierra is not null and v.cierra <= now()) then raise exception 'Esta votación ya está cerrada.'; end if;
  if v.quien = 'miembros' and not dem_es_miembro(v.ambito, v.ambito_ref, yo) then raise exception 'Aquí votan solo las personas de este espacio.'; end if;
  if jsonb_typeof(p_voto) is distinct from 'object' then raise exception 'Voto no válido.'; end if;
  if exists (select 1 from jsonb_each(p_voto) e where jsonb_typeof(e.value) <> 'number') then raise exception 'Voto no válido.'; end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}') into limpio from jsonb_each(p_voto) e where e.value::text::numeric <> 0;
  select count(*), coalesce(sum(e.value::text::numeric), 0) into n, total from jsonb_each(limpio) e;
  -- Entre las opciones que siguen en pie; en una lista en directo se conserva el voto de lo que ya sonó.
  select count(*) into malas from jsonb_each(limpio) e
    where not exists (select 1 from os_votacion_opciones o where o.votacion_id = v.id and o.id::text = e.key and o.estado <> 'retirada')
       or e.value::text::numeric <> trunc(e.value::text::numeric) or e.value::text::numeric < 0;
  if malas > 0 then raise exception 'Voto no válido.'; end if;
  select count(*) into vivas from os_votacion_opciones o where o.votacion_id = v.id and o.estado <> 'retirada';

  if n = 0 then
    if v.secreta then raise exception 'Elige algo antes de votar.'; end if;
    delete from os_votacion_votos where votacion_id = v.id and user_id = yo;
    update os_votaciones set rev = rev + 1 where id = v.id;
    return votacion_ver(v.id);
  end if;
  if v.tipo in ('si_no', 'unica') and (n <> 1 or total <> 1) then raise exception 'Elige una sola opción.'; end if;
  if v.tipo in ('multiple', 'cola', 'turnos') then
    if total <> n then raise exception 'Voto no válido.'; end if;
    if (select count(*) from jsonb_each(limpio) e join os_votacion_opciones o on o.id::text = e.key where v.tipo <> 'cola' or o.estado = 'activa') > v.max_votos then
      raise exception 'Puedes elegir % como mucho.', v.max_votos;
    end if;
  end if;
  if v.tipo = 'puntuacion' and exists (select 1 from jsonb_each(limpio) e where e.value::text::numeric > 5) then raise exception 'La nota va de 1 a 5.'; end if;
  if v.tipo = 'reparto' and total <> 100 then raise exception 'Reparte exactamente 100 puntos.'; end if;
  if v.tipo = 'cuadratica' and (select sum(power(e.value::text::numeric, 2)) from jsonb_each(limpio) e) > 100 then raise exception 'Te has pasado de los 100 créditos.'; end if;
  if v.tipo = 'ranking' then
    -- Llega el puesto (1, 2, 3…). Se guarda en puntos: el primero vale tantos como opciones hay, y baja de uno en uno.
    if (select array_agg(e.value::text::numeric order by e.value::text::numeric) from jsonb_each(limpio) e) is distinct from (select array_agg(g::numeric order by g) from generate_series(1, n) g) then
      raise exception 'Ordena las opciones sin repetir puesto.';
    end if;
    select jsonb_object_agg(e.key, vivas - e.value::text::numeric + 1) into limpio from jsonb_each(limpio) e;
  end if;
  if v.tipo = 'turnos' then
    for r in select o.texto, o.cupo, (select count(*) from os_votacion_votos x where x.votacion_id = v.id and x.user_id <> yo and x.contenido ? o.id::text) as usados
             from os_votacion_opciones o where o.votacion_id = v.id and limpio ? o.id::text loop
      if r.usados >= r.cupo then raise exception '«%» ya está completo.', r.texto; end if;
    end loop;
  end if;

  if v.secreta then
    if p_huella is null or p_huella !~ '^[0-9a-f]{64}$' then raise exception 'Falta el comprobante del voto secreto.'; end if;
    begin
      insert into os_votacion_votos (votacion_id, user_id, contenido) values (v.id, yo, null);
    exception when unique_violation then raise exception 'Ya votaste. Un voto secreto no se puede cambiar porque nadie sabe cuál es el tuyo.';
    end;
    insert into os_votacion_papeletas (huella, votacion_id, contenido) values (p_huella, v.id, limpio);
  else
    insert into os_votacion_votos (votacion_id, user_id, contenido) values (v.id, yo, limpio)
    on conflict (votacion_id, user_id) do update set contenido = excluded.contenido;
  end if;
  update os_votaciones set rev = rev + 1 where id = v.id;
  return votacion_ver(v.id);
end $$;

-- Quién votó qué, cuando el voto es con nombre y el recuento ya se puede ver. Quien no tiene cuenta no ve nombres.
create or replace function public.votacion_votantes(p_id uuid)
returns table (user_id uuid, contenido jsonb) language plpgsql stable security definer set search_path = public as $$
declare v os_votaciones; yo uuid := auth.uid();
begin
  select * into v from os_votaciones where id = p_id;
  if not found or yo is null or v.secreta or not dem_ve_votacion(v.ambito, v.ambito_ref, v.publica, v.autor, yo) then return; end if;
  if not ((votacion_ver(p_id)->>'resultados_visibles')::boolean) then return; end if;
  return query select x.user_id, x.contenido from os_votacion_votos x where x.votacion_id = v.id limit 500;
end $$;

-- Las papeletas secretas, al cerrar: cualquiera rehace el recuento y cada cual encuentra la suya por su comprobante.
create or replace function public.votacion_papeletas(p_id uuid)
returns table (huella text, contenido jsonb) language plpgsql stable security definer set search_path = public as $$
declare v os_votaciones;
begin
  select * into v from os_votaciones where id = p_id;
  if not found or not v.secreta or not dem_ve_votacion(v.ambito, v.ambito_ref, v.publica, v.autor, auth.uid()) then return; end if;
  if v.estado = 'abierta' and (v.cierra is null or v.cierra > now()) then return; end if;
  return query select b.huella, b.contenido from os_votacion_papeletas b where b.votacion_id = v.id order by b.huella;
end $$;

create or replace function public.votacion_sugerir(p_id uuid, p_opcion jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); v os_votaciones; t text := left(btrim(coalesce(p_opcion->>'texto', '')), 200);
begin
  if yo is null then raise exception 'Inicia sesión para proponer.'; end if;
  select * into v from os_votaciones where id = p_id for update;
  if not found or not dem_ve_votacion(v.ambito, v.ambito_ref, v.publica, v.autor, yo) then raise exception 'Esta votación no existe o no es para ti.'; end if;
  if v.estado <> 'abierta' or (v.cierra is not null and v.cierra <= now()) then raise exception 'Esta votación ya está cerrada.'; end if;
  if not v.sugerencias then raise exception 'Esta votación no admite opciones nuevas.'; end if;
  if v.quien = 'miembros' and not dem_es_miembro(v.ambito, v.ambito_ref, yo) then raise exception 'Aquí proponen solo las personas de este espacio.'; end if;
  if t = '' then raise exception 'Escribe qué propones.'; end if;
  if exists (select 1 from os_votacion_opciones o where o.votacion_id = v.id and o.estado in ('activa', 'sonando') and lower(o.texto) = lower(t) and coalesce(lower(o.detalle), '') = lower(btrim(coalesce(p_opcion->>'detalle', '')))) then
    raise exception 'Eso ya está en la lista: súmale tu voto.';
  end if;
  if (select count(*) from os_votacion_opciones o where o.votacion_id = v.id) >= 300 then raise exception 'La lista está llena.'; end if;
  if v.autor <> yo and (select count(*) from os_votacion_opciones o where o.votacion_id = v.id and o.autor = yo and o.estado = 'activa') >= 5 then
    raise exception 'Ya tienes cinco propuestas en la lista. Deja sitio a las demás personas.';
  end if;
  insert into os_votacion_opciones (votacion_id, texto, detalle, enlace, imagen, autor, orden)
  values (v.id, t, nullif(left(btrim(p_opcion->>'detalle'), 400), ''), nullif(btrim(p_opcion->>'enlace'), ''), nullif(btrim(p_opcion->>'imagen'), ''), yo,
          (select coalesce(max(o.orden), 0) + 1 from os_votacion_opciones o where o.votacion_id = v.id));
  update os_votaciones set rev = rev + 1 where id = v.id;
  return votacion_ver(v.id);
end $$;

-- Poner una canción, darla por hecha o retirar una opción. Una opción con votos de otras personas solo se retira en una lista en directo.
create or replace function public.votacion_opcion(p_opcion uuid, p_estado text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); v os_votaciones; o os_votacion_opciones; gestor boolean;
begin
  select * into o from os_votacion_opciones where id = p_opcion;
  if not found then raise exception 'Esa opción ya no está.'; end if;
  select * into v from os_votaciones where id = o.votacion_id for update;
  gestor := yo is not null and (v.autor = yo or dem_es_gestor(v.ambito, v.ambito_ref, yo));
  if p_estado not in ('activa', 'sonando', 'hecha', 'retirada') then raise exception 'Estado no válido.'; end if;
  if not gestor and not (p_estado = 'retirada' and o.autor = yo and v.sugerencias) then raise exception 'Eso lo hace quien lleva la votación.'; end if;
  if v.estado <> 'abierta' or (v.cierra is not null and v.cierra <= now()) then raise exception 'Esta votación ya está cerrada.'; end if;
  if v.tipo <> 'cola' then
    if p_estado <> 'retirada' then raise exception 'Solo en una lista en directo.'; end if;
    if v.secreta or exists (select 1 from os_votacion_votos x where x.votacion_id = v.id and x.contenido ? o.id::text) then raise exception 'Ya tiene votos: no se puede retirar.'; end if;
  end if;
  if p_estado = 'sonando' then update os_votacion_opciones set estado = 'hecha' where votacion_id = v.id and estado = 'sonando' and id <> o.id; end if;
  update os_votacion_opciones set estado = p_estado where id = o.id;
  if p_estado = 'retirada' then update os_votacion_votos set contenido = contenido - o.id::text where votacion_id = v.id and contenido ? o.id::text; end if;
  update os_votaciones set rev = rev + 1 where id = v.id;
  return votacion_ver(v.id);
end $$;

-- Cerrar o anular antes de tiempo. Una decisión importante o secreta no se adelanta: solo se anula, y queda escrito.
create or replace function public.votacion_cerrar(p_id uuid, p_anular boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); v os_votaciones;
begin
  select * into v from os_votaciones where id = p_id for update;
  if not found or yo is null or not (v.autor = yo or dem_es_gestor(v.ambito, v.ambito_ref, yo)) then raise exception 'Eso lo hace quien lleva la votación.'; end if;
  if v.estado <> 'abierta' or (v.cierra is not null and v.cierra <= now()) then raise exception 'Esta votación ya está cerrada.'; end if;
  if not p_anular and v.nivel in ('secreta', 'importante') then raise exception 'Esta votación se cierra en su fecha: adelantar el cierre dejaría fuera a quien aún no ha votado.'; end if;
  update os_votaciones set estado = case when p_anular then 'anulada' else 'cerrada' end, cierra = case when p_anular then cierra else now() end, rev = rev + 1 where id = v.id;
  return votacion_ver(v.id);
end $$;

-- ─────────────────────────── 3. Avisos a las personas afectadas ───────────────────────────
create table if not exists public.os_avisos_democracia (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  globales    boolean not null default true,
  silenciados text[] not null default '{}'
);
alter table public.os_avisos_democracia enable row level security;
revoke all on public.os_avisos_democracia from public, anon;
grant select, insert, update, delete on public.os_avisos_democracia to authenticated;
drop policy if exists os_avisos_democracia_mios on public.os_avisos_democracia;
create policy os_avisos_democracia_mios on public.os_avisos_democracia for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A quién afecta una propuesta y POR QUÉ. Una cuenta sale una vez, con el motivo más directo.
create or replace function public.dem_afectados(p_proposal uuid)
returns table (uid uuid, vota boolean, motivo text) language plpgsql stable security definer set search_path = public as $$
declare p record;
begin
  select pr.scope, pr.scope_ref, pr.params, pr.author into p from proposals pr where pr.id = p_proposal;
  if not found then return; end if;
  return query
  with ent as (
    select gov_resolve_slug(p.scope_ref) as slug, true as v, 1 as peso where p.scope_ref is not null and p.scope not in ('account', 'message')
    union all
    select gov_resolve_slug(t->>'scopeRef'), true, 1 from jsonb_array_elements(case when jsonb_typeof(p.params->'reach'->'targets') = 'array' then p.params->'reach'->'targets' else '[]' end) t
    union all
    select gov_resolve_slug(a->>'slug'), false, 2 from jsonb_array_elements(case when jsonb_typeof(p.params->'political'->'affects') = 'array' then p.params->'political'->'affects' else '[]' end) a
  ), gente as (
    select m.uid as u, e.v, e.peso, 'Formas parte de ' || coalesce(
        (select g.name from os_groups g where g.slug = e.slug), (select g.name from os_pages g where g.slug = e.slug),
        (select g.title from os_events g where g.slug = e.slug), e.slug) as porque, e.slug
    from ent e cross join lateral dem_miembros('group', e.slug) m
    union all
    select pr.user_id, true, 3, 'Es una propuesta para toda la red', null
    from (select distinct user_id from profiles where user_id is not null order by user_id limit 5000) pr where p.scope = 'global'
  )
  select distinct on (g.u) g.u, g.v, g.porque from gente g
  left join os_avisos_democracia a on a.user_id = g.u
  where g.u is not null and g.u <> p.author
    and not (g.slug is not null and g.slug = any (coalesce(a.silenciados, '{}')))
    and not (g.slug is null and a.globales is false)
  order by g.u, g.peso;
end $$;

-- Avisar. 'nueva' es idempotente: llamarla dos veces no repite avisos. Devuelve a cuántas personas avisó.
create or replace function public.gov_notificar_afectados(p_proposal uuid)
returns int language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); p record; n int;
begin
  select pr.author, pr.title, pr.scope, pr.scope_ref into p from proposals pr where pr.id = p_proposal;
  if not found or yo is null or not (p.author = yo or dem_es_gestor('group', gov_resolve_slug(p.scope_ref), yo)) then raise exception 'Solo quien propone o cuida el espacio puede avisar.'; end if;
  -- Nadie puede usar los avisos para bombardear: 3 propuestas a toda la red y 20 en total por persona y día.
  if (select count(*) filter (where pr.scope = 'global' and p.scope = 'global') >= 3 or count(*) >= 20 from proposals pr
      where pr.author = p.author and pr.id <> p_proposal and exists (select 1 from proposal_notifications x where x.proposal_id = pr.id and x.created_at > now() - interval '1 day')) then
    raise exception 'Hoy ya se han enviado muchos avisos tuyos. La propuesta está publicada; los avisos vuelven mañana.';
  end if;
  insert into proposal_notifications (proposal_id, user_id, kind, message, seen)
  select p_proposal, a.uid, case when a.vota then 'vote_request' else 'affected' end, 'Nueva propuesta: «' || p.title || '». ' || a.motivo || '.', false
  from dem_afectados(p_proposal) a
  where not exists (select 1 from proposal_notifications x where x.proposal_id = p_proposal and x.user_id = a.uid and x.kind in ('vote_request', 'affected'));
  get diagnostics n = row_count;
  return n;
end $$;

-- Si el texto de una propuesta abierta cambia (una enmienda aprobada, por ejemplo), se avisa sola a las mismas
-- personas: su voto podría ser otro. Como mucho tres avisos de cambios al día por propuesta.
create or replace function public.dem_avisar_cambio() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(distinct x.created_at) from proposal_notifications x where x.proposal_id = new.id and x.kind = 'info' and x.created_at > now() - interval '1 day') < 3 then
    insert into proposal_notifications (proposal_id, user_id, kind, message, seen)
    select new.id, a.uid, 'info', 'Ha cambiado el texto de «' || new.title || '». Revisa si tu voto sigue siendo el mismo. ' || a.motivo || '.', false from dem_afectados(new.id) a;
  end if;
  return null;
end $$;
drop trigger if exists dem_avisar_cambio on public.proposals;
create trigger dem_avisar_cambio after update of title, description on public.proposals for each row
  when (new.status = 'open' and (old.title is distinct from new.title or old.description is distinct from new.description)) execute function public.dem_avisar_cambio();

-- Las propuestas del estudio de IA de un grupo viven en otra tabla y nadie se enteraba de ellas.
create or replace function public.dem_avisar_grupo_ia() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, kind, title, body, link, seen)
  select distinct m.member, 'propuesta', left('Nueva propuesta: «' || new.title || '»', 200), 'Tu grupo decide sobre su IA. Entra a votar.', '/grupo-ai/' || new.group_id, false
  from group_members m where m.group_id::text = new.group_id::text and m.member is not null and m.member <> new.author;
  return null;
end $$;
do $$ begin
  if to_regclass('public.group_ai_proposals') is not null and to_regclass('public.group_members') is not null then
    drop trigger if exists dem_avisar_grupo_ia on public.group_ai_proposals;
    create trigger dem_avisar_grupo_ia after insert on public.group_ai_proposals for each row execute function public.dem_avisar_grupo_ia();
  end if;
end $$;

-- Cuánta gente recibirá el aviso, antes de publicar (solo el número).
create or replace function public.dem_contar_afectados(p_scope text, p_ref text, p_entidades text[])
returns int language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then 0
    when p_scope = 'global' then (select count(distinct user_id)::int from profiles where user_id is not null and user_id <> auth.uid())
    else (select count(distinct m.uid)::int from (select gov_resolve_slug(p_ref) as s union select gov_resolve_slug(x) from unnest(coalesce(p_entidades, '{}')) x) e
          cross join lateral dem_miembros('group', e.s) m where m.uid <> auth.uid()) end;
$$;

-- ─────────────────────────── 4. Asambleas ───────────────────────────
create table if not exists public.os_asambleas (
  id           uuid primary key default gen_random_uuid(),
  convoca      uuid not null references auth.users(id) on delete cascade,
  titulo       text not null check (char_length(titulo) between 1 and 200),
  motivo       text check (motivo is null or char_length(motivo) <= 4000),
  ambito       text not null check (ambito in ('global', 'group', 'page', 'community', 'event', 'chat')),
  ambito_ref   text,
  proposal_id  uuid,
  votacion_id  uuid references public.os_votaciones(id) on delete set null,
  empieza      timestamptz not null,
  termina      timestamptz,
  presencial   boolean not null default true,
  lugar        text check (lugar is null or char_length(lugar) <= 300),
  mapa         text check (mapa is null or (char_length(mapa) <= 600 and mapa ~ '^(https://|/[^/\\])')),
  aforo        int check (aforo is null or aforo between 1 and 100000),
  video        boolean not null default false,
  enlace_video text check (enlace_video is null or (char_length(enlace_video) <= 600 and enlace_video ~ '^(https://|http://localhost|/[^/\\])')),
  orden_dia    jsonb not null default '[]',
  acta         text check (acta is null or char_length(acta) <= 20000),
  estado       text not null default 'convocada' check (estado in ('convocada', 'celebrada', 'cancelada')),
  rev          bigint not null default 0,
  creada       timestamptz not null default now(),
  check (presencial or video), check (not presencial or lugar is not null), check (termina is null or termina > empieza)
);
create index if not exists os_asambleas_ambito_idx on public.os_asambleas (ambito, ambito_ref, empieza);
create index if not exists os_asambleas_prop_idx on public.os_asambleas (proposal_id);
create table if not exists public.os_asamblea_asistencia (
  asamblea_id uuid not null references public.os_asambleas(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  modo        text not null check (modo in ('presencial', 'video', 'quiza', 'no')),
  primary key (asamblea_id, user_id)
);

create or replace function public.dem_ve_asamblea(p_id uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_uid is not null and exists (select 1 from os_asambleas a where a.id = p_id and (
    a.convoca = p_uid or dem_es_miembro(a.ambito, a.ambito_ref, p_uid)
    or exists (select 1 from os_asamblea_asistencia x where x.asamblea_id = a.id and x.user_id = p_uid)
    or (a.proposal_id is not null and exists (select 1 from dem_afectados(a.proposal_id) d where d.uid = p_uid))));
$$;
create or replace function public.dem_veo_asamblea(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$ select public.dem_ve_asamblea(p_id, auth.uid()); $$;
alter table public.os_asambleas enable row level security;
alter table public.os_asamblea_asistencia enable row level security;
revoke all on public.os_asambleas, public.os_asamblea_asistencia from public, anon, authenticated;
grant select on public.os_asambleas to authenticated;
drop policy if exists os_asambleas_ver on public.os_asambleas;
create policy os_asambleas_ver on public.os_asambleas for select to authenticated using (public.dem_veo_asamblea(id));

-- Aviso general a las personas de una asamblea (sin quien convoca). Con propuesta, a todas las afectadas.
create or replace function public.dem_avisar_asamblea(p_id uuid, p_titulo text, p_cuerpo text)
returns int language plpgsql security definer set search_path = public as $$
declare a os_asambleas; n int;
begin
  select * into a from os_asambleas where id = p_id;
  insert into notifications (user_id, kind, title, body, link, seen)
  select u.uid, 'asamblea', left(p_titulo, 200), left(p_cuerpo, 500), '/asamblea/' || a.id, false from (
    select m.uid from dem_miembros(a.ambito, a.ambito_ref) m
    union select d.uid from dem_afectados(a.proposal_id) d where a.proposal_id is not null
    union select x.user_id from os_votacion_votos x where a.votacion_id is not null and x.votacion_id = a.votacion_id
    union select x.user_id from os_asamblea_asistencia x where x.asamblea_id = a.id and x.modo <> 'no'
  ) u left join os_avisos_democracia s on s.user_id = u.uid
  where u.uid <> a.convoca and not (a.ambito_ref is not null and a.ambito_ref = any (coalesce(s.silenciados, '{}')));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.asamblea_convocar(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); a os_asambleas; pr record; vo os_votaciones; n int;
begin
  if yo is null then raise exception 'Inicia sesión para convocar una asamblea.'; end if;
  a.proposal_id := nullif(p->>'proposal_id', '')::uuid; a.votacion_id := nullif(p->>'votacion_id', '')::uuid;
  a.ambito := coalesce(nullif(p->>'ambito', ''), 'global'); a.ambito_ref := nullif(p->>'ambito_ref', '');
  if a.proposal_id is not null then
    select x.scope, x.scope_ref, x.author into pr from proposals x where x.id = a.proposal_id;
    if not found then raise exception 'Esa propuesta ya no existe.'; end if;
    a.ambito := case when pr.scope in ('group', 'page', 'community') then pr.scope else 'global' end;
    a.ambito_ref := case when a.ambito = 'global' then null else gov_resolve_slug(pr.scope_ref) end;
    if a.ambito = 'global' and pr.author <> yo then raise exception 'En una propuesta para toda la red convoca quien la presentó.'; end if;
  elsif a.votacion_id is not null then
    select * into vo from os_votaciones where id = a.votacion_id;
    if not found then raise exception 'Esa votación ya no existe.'; end if;
    a.ambito := case when vo.ambito = 'perfil' then 'global' else vo.ambito end; a.ambito_ref := case when a.ambito = 'global' then null else vo.ambito_ref end;
    if a.ambito = 'global' and vo.autor <> yo then raise exception 'En una votación para toda la red convoca quien la abrió.'; end if;
  elsif a.ambito = 'global' then raise exception 'Elige el grupo o la decisión para la que convocas.';
  end if;
  if a.ambito <> 'global' and not dem_es_miembro(a.ambito, a.ambito_ref, yo) then raise exception 'Convoca quien forma parte de este espacio.'; end if;
  a.empieza := (p->>'empieza')::timestamptz; a.termina := nullif(p->>'termina', '')::timestamptz;
  if a.empieza is null or a.empieza <= now() then raise exception 'La asamblea tiene que ser más tarde que ahora.'; end if;
  if (select count(*) from os_asambleas x where x.convoca = yo and x.creada > now() - interval '1 day') >= 10 then raise exception 'Has convocado muchas asambleas hoy. Espera a mañana.'; end if;
  insert into os_asambleas (convoca, titulo, motivo, ambito, ambito_ref, proposal_id, votacion_id, empieza, termina, presencial, lugar, mapa, aforo, video, enlace_video, orden_dia)
  values (yo, left(btrim(p->>'titulo'), 200), nullif(left(btrim(p->>'motivo'), 4000), ''), a.ambito, a.ambito_ref, a.proposal_id, a.votacion_id, a.empieza, a.termina,
    coalesce((p->>'presencial')::boolean, true), nullif(btrim(p->>'lugar'), ''), nullif(btrim(p->>'mapa'), ''), nullif(p->>'aforo', '')::int,
    coalesce((p->>'video')::boolean, false), nullif(btrim(p->>'enlace_video'), ''),
    coalesce((select jsonb_agg(left(t.value, 300)) from (select value from jsonb_array_elements_text(case when jsonb_typeof(p->'orden_dia') = 'array' then p->'orden_dia' else '[]' end) where btrim(value) <> '' limit 40) t), '[]'))
  returning * into a;
  insert into os_asamblea_asistencia values (a.id, yo, case when a.presencial then 'presencial' else 'video' end);
  n := dem_avisar_asamblea(a.id, 'Asamblea: ' || a.titulo, coalesce(case when a.presencial then 'En ' || a.lugar end, 'Por videollamada') || case when a.presencial and a.video then ', o por videollamada' else '' end || '. Di si vas y añádela a tu calendario.');
  return jsonb_build_object('id', a.id, 'avisadas', n);
end $$;

create or replace function public.asamblea_ver(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare yo uuid := auth.uid(); a os_asambleas;
begin
  if not dem_ve_asamblea(p_id, yo) then return null; end if;
  select * into a from os_asambleas where id = p_id;
  return to_jsonb(a) || jsonb_build_object(
    'mi_modo', (select x.modo from os_asamblea_asistencia x where x.asamblea_id = a.id and x.user_id = yo),
    'cuenta', (select coalesce(jsonb_object_agg(t.modo, t.n), '{}') from (select x.modo, count(*) n from os_asamblea_asistencia x where x.asamblea_id = a.id group by 1) t),
    'asistentes', (select coalesce(jsonb_agg(jsonb_build_object('uid', t.user_id, 'modo', t.modo)), '[]') from (select x.user_id, x.modo from os_asamblea_asistencia x where x.asamblea_id = a.id and x.modo in ('presencial', 'video') limit 60) t),
    'puedo_gestionar', a.convoca = yo or dem_es_gestor(a.ambito, a.ambito_ref, yo));
end $$;

create or replace function public.asambleas_de(p_ambito text default null, p_ref text default null, p_proposal uuid default null, p_votacion uuid default null)
returns setof uuid language sql stable security definer set search_path = public as $$
  select a.id from os_asambleas a
  where auth.uid() is not null and a.estado <> 'cancelada'
    and (case when p_proposal is not null then a.proposal_id = p_proposal when p_votacion is not null then a.votacion_id = p_votacion
              when p_ambito is not null then dem_mismo_espacio(a.ambito, a.ambito_ref, p_ambito, p_ref)
              else a.empieza > now() - interval '1 day' end)
    and dem_ve_asamblea(a.id, auth.uid())
  order by a.empieza desc limit 40;
$$;

create or replace function public.asamblea_responder(p_id uuid, p_modo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); a os_asambleas;
begin
  if not dem_ve_asamblea(p_id, yo) then raise exception 'Esta asamblea no existe o no es para ti.'; end if;
  select * into a from os_asambleas where id = p_id for update;
  if a.estado <> 'convocada' then raise exception 'Esta asamblea ya no admite respuestas.'; end if;
  if p_modo not in ('presencial', 'video', 'quiza', 'no') or (p_modo = 'presencial' and not a.presencial) or (p_modo = 'video' and not a.video) then raise exception 'Respuesta no válida.'; end if;
  if p_modo = 'presencial' and a.aforo is not null and (select count(*) from os_asamblea_asistencia x where x.asamblea_id = a.id and x.modo = 'presencial' and x.user_id <> yo) >= a.aforo then
    raise exception 'El lugar ya está completo.%', case when a.video then ' Puedes asistir por videollamada.' else '' end;
  end if;
  insert into os_asamblea_asistencia values (a.id, yo, p_modo) on conflict (asamblea_id, user_id) do update set modo = excluded.modo;
  update os_asambleas set rev = rev + 1 where id = a.id;
  return asamblea_ver(a.id);
end $$;

-- Cambiar fecha, lugar o enlace, cancelar y guardar el acta. Si cambia cuándo o dónde, se avisa otra vez.
create or replace function public.asamblea_cambiar(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); a os_asambleas; b os_asambleas;
begin
  select * into a from os_asambleas where id = p_id for update;
  if not found or yo is null or not (a.convoca = yo or dem_es_gestor(a.ambito, a.ambito_ref, yo)) then raise exception 'Eso lo hace quien convoca.'; end if;
  if a.estado = 'cancelada' then raise exception 'Esta asamblea está cancelada.'; end if;
  update os_asambleas set
    empieza = coalesce(nullif(p->>'empieza', '')::timestamptz, empieza),
    termina = case when p ? 'empieza' then nullif(p->>'termina', '')::timestamptz else termina end,
    lugar = coalesce(nullif(btrim(p->>'lugar'), ''), lugar),
    enlace_video = coalesce(nullif(btrim(p->>'enlace_video'), ''), enlace_video),
    acta = case when p ? 'acta' then nullif(left(btrim(p->>'acta'), 20000), '') else acta end,
    estado = case when p->>'estado' in ('celebrada', 'cancelada') then p->>'estado' else estado end, rev = rev + 1
  where id = a.id returning * into b;
  if b.estado = 'cancelada' then perform dem_avisar_asamblea(a.id, 'Asamblea cancelada: ' || a.titulo, 'Ya no se celebra. Quítala de tu calendario si la añadiste.');
  elsif b.acta is not null and a.acta is null then perform dem_avisar_asamblea(a.id, 'Acta publicada: ' || a.titulo, 'Ya puedes leer lo que se acordó.');
  elsif b.empieza <> a.empieza or b.lugar is distinct from a.lugar then perform dem_avisar_asamblea(a.id, 'Cambia la asamblea: ' || a.titulo, 'Hay fecha o lugar nuevos. Revísalo.');
  end if;
  return asamblea_ver(a.id);
end $$;

-- ─────────────────────────── 5. Recursos ───────────────────────────
create table if not exists public.os_recursos (
  id         uuid primary key default gen_random_uuid(),
  ambito     text not null check (ambito in ('global', 'group', 'page', 'community', 'event')),
  ambito_ref text,
  creado_por uuid not null references auth.users(id) on delete cascade,
  nombre     text not null check (char_length(nombre) between 1 and 160),
  clase      text not null default 'herramienta' check (char_length(clase) <= 40),
  detalle    text check (detalle is null or char_length(detalle) <= 2000),
  unidad     text not null default 'unidades' check (char_length(unidad) between 1 and 30),
  total      numeric not null default 1 check (total >= 0),
  minimo     numeric not null default 0 check (minimo >= 0),
  lugar      text check (lugar is null or char_length(lugar) <= 200),
  aprobar    boolean not null default false,
  voluntarios int not null default 0 check (voluntarios between 0 and 10000),
  estado     text not null default 'disponible' check (estado in ('disponible', 'mantenimiento', 'retirado')),
  rev        bigint not null default 0,
  creado     timestamptz not null default now()
);
create index if not exists os_recursos_ambito_idx on public.os_recursos (ambito, ambito_ref);
create table if not exists public.os_recurso_usos (
  id         uuid primary key default gen_random_uuid(),
  recurso_id uuid not null references public.os_recursos(id) on delete cascade,
  persona    uuid not null references auth.users(id) on delete cascade,
  clase      text not null check (clase in ('asignacion', 'reserva', 'voluntariado', 'entrada', 'salida')),
  cantidad   numeric not null check (cantidad > 0),
  desde      timestamptz not null default now(),
  hasta      timestamptz,
  estado     text not null check (estado in ('pendiente', 'activa', 'terminada', 'rechazada', 'cancelada')),
  nota       text check (nota is null or char_length(nota) <= 500),
  creado     timestamptz not null default now(),
  check (hasta is null or hasta > desde)
);
create index if not exists os_recurso_usos_idx on public.os_recurso_usos (recurso_id, estado, desde);
create table if not exists public.os_recurso_notas (
  id         uuid primary key default gen_random_uuid(),
  recurso_id uuid not null references public.os_recursos(id) on delete cascade,
  autor      uuid not null references auth.users(id) on delete cascade,
  texto      text not null check (char_length(texto) <= 2000),
  adjuntos   jsonb not null default '[]',
  creado     timestamptz not null default now()
);
create index if not exists os_recurso_notas_idx on public.os_recurso_notas (recurso_id, creado);
alter table public.os_recursos enable row level security;
alter table public.os_recurso_usos enable row level security;
alter table public.os_recurso_notas enable row level security;
revoke all on public.os_recursos, public.os_recurso_usos, public.os_recurso_notas from public, anon, authenticated;
grant select on public.os_recursos to authenticated;
drop policy if exists os_recursos_ver on public.os_recursos;
create policy os_recursos_ver on public.os_recursos for select to authenticated using (public.dem_soy_miembro(ambito, ambito_ref));

create or replace function public.dem_cuida_recurso(r public.os_recursos, p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_uid is not null and (r.creado_por = p_uid or dem_es_gestor(r.ambito, r.ambito_ref, p_uid));
$$;

-- Lo máximo ocupado a la vez entre dos fechas (sin hasta = sin fin).
create or replace function public.dem_ocupado(p_recurso uuid, p_desde timestamptz, p_hasta timestamptz, p_sin uuid default null)
returns numeric language sql stable security definer set search_path = public as $$
  with u as (select desde, coalesce(hasta, 'infinity') as hasta, cantidad from os_recurso_usos
             where recurso_id = p_recurso and estado = 'activa' and clase in ('asignacion', 'reserva') and id is distinct from p_sin
               and desde < coalesce(p_hasta, 'infinity') and coalesce(hasta, 'infinity') > p_desde),
       t as (select p_desde as m union select desde from u where desde > p_desde)
  select coalesce(max((select coalesce(sum(u.cantidad), 0) from u where u.desde <= t.m and u.hasta > t.m)), 0) from t;
$$;

create or replace function public.recurso_guardar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); r os_recursos; rid uuid := nullif(p->>'id', '')::uuid; amb text := coalesce(nullif(p->>'ambito', ''), 'global'); ref text := nullif(p->>'ambito_ref', '');
begin
  if yo is null then raise exception 'Inicia sesión para administrar recursos.'; end if;
  if rid is null then
    if not dem_es_miembro(amb, ref, yo) then raise exception 'Solo quien forma parte de este espacio añade recursos.'; end if;
    insert into os_recursos (ambito, ambito_ref, creado_por, nombre, clase, detalle, unidad, total, minimo, lugar, aprobar, voluntarios)
    values (amb, case when amb = 'global' then null else ref end, yo, btrim(p->>'nombre'), coalesce(nullif(p->>'clase', ''), 'herramienta'), nullif(btrim(p->>'detalle'), ''), coalesce(nullif(btrim(p->>'unidad'), ''), 'unidades'),
      coalesce((p->>'total')::numeric, 1), coalesce((p->>'minimo')::numeric, 0), nullif(btrim(p->>'lugar'), ''), coalesce((p->>'aprobar')::boolean, false), coalesce((p->>'voluntarios')::int, 0))
    returning id into rid;
    return rid;
  end if;
  select * into r from os_recursos where id = rid for update;
  if not found or not dem_cuida_recurso(r, yo) then raise exception 'Solo quien cuida este recurso puede cambiarlo.'; end if;
  if p ? 'total' and (p->>'total')::numeric < dem_ocupado(r.id, now(), null) then raise exception 'Hay más cantidad asignada o reservada que ese total.'; end if;
  update os_recursos set nombre = coalesce(nullif(btrim(p->>'nombre'), ''), nombre), clase = coalesce(nullif(p->>'clase', ''), clase),
    detalle = case when p ? 'detalle' then nullif(btrim(p->>'detalle'), '') else detalle end, unidad = coalesce(nullif(btrim(p->>'unidad'), ''), unidad),
    total = coalesce((p->>'total')::numeric, total), minimo = coalesce((p->>'minimo')::numeric, minimo),
    lugar = case when p ? 'lugar' then nullif(btrim(p->>'lugar'), '') else lugar end, aprobar = coalesce((p->>'aprobar')::boolean, aprobar),
    voluntarios = coalesce((p->>'voluntarios')::int, voluntarios), estado = coalesce(nullif(p->>'estado', ''), estado), rev = rev + 1 where id = rid;
  return rid;
end $$;

-- Pedir, reservar, asignar, ofrecerse, o anotar lo que entra y lo que se gasta. El cupo se comprueba aquí, con el recurso bloqueado.
create or replace function public.recurso_usar(p_recurso uuid, p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); r os_recursos; cuida boolean; c text := p->>'clase'; q numeric := coalesce((p->>'cantidad')::numeric, 1);
  d timestamptz := coalesce(nullif(p->>'desde', '')::timestamptz, now()); h timestamptz := nullif(p->>'hasta', '')::timestamptz; quien uuid := coalesce(nullif(p->>'persona', '')::uuid, auth.uid()); est text;
begin
  select * into r from os_recursos where id = p_recurso for update;
  if not found or not dem_es_miembro(r.ambito, r.ambito_ref, yo) then raise exception 'Este recurso no existe o no es para ti.'; end if;
  cuida := dem_cuida_recurso(r, yo);
  if quien <> yo and not cuida then raise exception 'Solo quien cuida el recurso lo asigna a otra persona.'; end if;
  if quien <> yo and not dem_es_miembro(r.ambito, r.ambito_ref, quien) then raise exception 'Esa persona no forma parte de este espacio.'; end if;
  if q <= 0 then raise exception 'La cantidad tiene que ser mayor que cero.'; end if;
  if c in ('entrada', 'salida') then
    if not cuida then raise exception 'Las existencias las cambia quien cuida el recurso.'; end if;
    if c = 'salida' and r.total - q < dem_ocupado(r.id, now(), null) then raise exception 'No queda tanto libre.'; end if;
    update os_recursos set total = total + case when c = 'entrada' then q else -q end, rev = rev + 1 where id = r.id;
    insert into os_recurso_usos (recurso_id, persona, clase, cantidad, estado, nota) values (r.id, quien, c, q, 'terminada', nullif(btrim(p->>'nota'), ''));
    return 'terminada';
  end if;
  if r.estado <> 'disponible' then raise exception 'Este recurso no está disponible ahora.'; end if;
  if c = 'reserva' and h is null then raise exception 'Una reserva necesita principio y fin.'; end if;
  if c = 'voluntariado' then
    if exists (select 1 from os_recurso_usos u where u.recurso_id = r.id and u.persona = quien and u.clase = c and u.estado in ('activa', 'pendiente') and (u.hasta is null or u.hasta > now())) then raise exception 'Ya constas como voluntariado de este recurso.'; end if;
    q := 1; est := 'activa';
  elsif c in ('asignacion', 'reserva') then
    if r.total - dem_ocupado(r.id, d, h) < q then raise exception 'No queda tanto libre en esas fechas: hay % % disponibles.', trim_scale(greatest(0, r.total - dem_ocupado(r.id, d, h))), r.unidad; end if;
    est := case when r.aprobar and not cuida then 'pendiente' else 'activa' end;
  else raise exception 'Movimiento no válido.'; end if;
  insert into os_recurso_usos (recurso_id, persona, clase, cantidad, desde, hasta, estado, nota) values (r.id, quien, c, q, d, h, est, nullif(btrim(p->>'nota'), ''));
  update os_recursos set rev = rev + 1 where id = r.id;
  if est = 'pendiente' and r.creado_por <> yo then
    insert into notifications (user_id, kind, title, body, link, seen) values (r.creado_por, 'recurso', 'Piden «' || r.nombre || '»', 'Aprueba o rechaza la petición.', '/decisiones?tab=recursos&ambito=' || r.ambito || coalesce('&ref=' || r.ambito_ref, '') || '&r=' || r.id, false);
  end if;
  return est;
end $$;

create or replace function public.recurso_resolver(p_uso uuid, p_estado text)
returns void language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); u os_recurso_usos; r os_recursos; cuida boolean;
begin
  select * into u from os_recurso_usos where id = p_uso;
  if not found then raise exception 'Ese movimiento ya no está.'; end if;
  select * into r from os_recursos where id = u.recurso_id for update;
  select * into u from os_recurso_usos where id = p_uso;
  cuida := dem_cuida_recurso(r, yo);
  if p_estado in ('activa', 'rechazada') then
    if not cuida or u.estado <> 'pendiente' then raise exception 'Eso lo decide quien cuida el recurso.'; end if;
    if p_estado = 'activa' and r.total - dem_ocupado(r.id, u.desde, u.hasta) < u.cantidad then raise exception 'Ya no queda tanto libre en esas fechas.'; end if;
  elsif p_estado in ('terminada', 'cancelada') then
    if yo is null or not (cuida or u.persona = yo) or u.estado not in ('pendiente', 'activa') then raise exception 'No puedes cambiar ese movimiento.'; end if;
  else raise exception 'Estado no válido.'; end if;
  update os_recurso_usos set estado = p_estado, hasta = case when p_estado = 'terminada' and desde < now() then least(coalesce(hasta, now()), now()) else hasta end where id = u.id;
  update os_recursos set rev = rev + 1 where id = r.id;
  if p_estado in ('activa', 'rechazada') and u.persona <> yo then
    insert into notifications (user_id, kind, title, body, link, seen) values (u.persona, 'recurso', case when p_estado = 'activa' then 'Aprobado: «' else 'No aprobado: «' end || r.nombre || '»', null, '/decisiones?tab=recursos&ambito=' || r.ambito || coalesce('&ref=' || r.ambito_ref, '') || '&r=' || r.id, false);
  end if;
end $$;

create or replace function public.recurso_anotar(p_recurso uuid, p_texto text, p_adjuntos jsonb default '[]')
returns uuid language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); r os_recursos; nid uuid;
begin
  select * into r from os_recursos where id = p_recurso;
  if not found or not dem_es_miembro(r.ambito, r.ambito_ref, yo) then raise exception 'Este recurso no existe o no es para ti.'; end if;
  if jsonb_typeof(p_adjuntos) <> 'array' or jsonb_array_length(p_adjuntos) > 12 or length(p_adjuntos::text) > 8000 then raise exception 'Demasiados adjuntos.'; end if;
  if exists (select 1 from jsonb_array_elements(p_adjuntos) a where coalesce(a->>'url', '') !~ '^(https://|/[^/\\])') then raise exception 'Un adjunto no tiene una dirección válida.'; end if;
  if btrim(coalesce(p_texto, '')) = '' and jsonb_array_length(p_adjuntos) = 0 then raise exception 'Escribe algo o adjunta algo.'; end if;
  insert into os_recurso_notas (recurso_id, autor, texto, adjuntos) values (r.id, yo, left(btrim(coalesce(p_texto, '')), 2000), p_adjuntos) returning id into nid;
  update os_recursos set rev = rev + 1 where id = r.id;
  return nid;
end $$;

create or replace function public.recursos_de(p_ambito text, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare yo uuid := auth.uid();
begin
  if not dem_es_miembro(p_ambito, p_ref, yo) then return null; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object(
      'libre', greatest(0, r.total - dem_ocupado(r.id, now(), now() + interval '1 second')), 'cuido', dem_cuida_recurso(r, yo),
      'usos', (select coalesce(jsonb_agg(to_jsonb(u) order by u.desde), '[]') from (select * from os_recurso_usos x where x.recurso_id = r.id and (x.estado = 'pendiente' or (x.estado = 'activa' and (x.hasta is null or x.hasta > now()))) order by x.desde limit 60) u),
      'historial', (select coalesce(jsonb_agg(to_jsonb(u) order by u.creado desc), '[]') from (select * from os_recurso_usos x where x.recurso_id = r.id and not (x.estado = 'pendiente' or (x.estado = 'activa' and (x.hasta is null or x.hasta > now()))) order by x.creado desc limit 12) u),
      'notas', (select coalesce(jsonb_agg(to_jsonb(n) order by n.creado), '[]') from (select * from os_recurso_notas x where x.recurso_id = r.id order by x.creado desc limit 30) n)
    ) order by r.nombre), '[]') from (select * from os_recursos x where dem_mismo_espacio(x.ambito, x.ambito_ref, p_ambito, p_ref) and x.estado <> 'retirado' order by x.nombre limit 200) r);
end $$;

-- Lo que tiene fecha y me toca, para el calendario: cierres de votaciones y asambleas de los próximos 90 días.
create or replace function public.dem_agenda()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.cuando), '[]') from (
    (select 'votacion' clase, v.id, v.titulo, v.cierra cuando, null::text lugar,
            not exists (select 1 from os_votacion_votos z where z.votacion_id = v.id and z.user_id = auth.uid()) pendiente
       from os_votaciones v
      where auth.uid() is not null and v.estado = 'abierta' and v.cierra between now() and now() + interval '90 days'
        and (v.autor = auth.uid() or (v.ambito <> 'global' and dem_es_miembro(v.ambito, v.ambito_ref, auth.uid())))
      order by v.cierra limit 60)
    union all
    (select 'asamblea', a.id, a.titulo, a.empieza, nullif(concat_ws(' · ', a.lugar, case when a.video then 'Videollamada' end), ''),
            not exists (select 1 from os_asamblea_asistencia z where z.asamblea_id = a.id and z.user_id = auth.uid())
       from os_asambleas a
      where auth.uid() is not null and a.estado = 'convocada' and a.empieza between now() - interval '3 hours' and now() + interval '90 days'
        and dem_ve_asamblea(a.id, auth.uid()) and (a.ambito <> 'global' or a.convoca = auth.uid() or exists (select 1 from os_asamblea_asistencia z where z.asamblea_id = a.id and z.user_id = auth.uid()))
        and not exists (select 1 from os_asamblea_asistencia z where z.asamblea_id = a.id and z.user_id = auth.uid() and z.modo = 'no')
      order by a.empieza limit 60)) x;
$$;

-- ─────────────────────────── 6. Permisos y tiempo real ───────────────────────────
-- Internas: nadie las llama desde fuera.
revoke execute on function public.dem_mismo_espacio(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.dem_miembros(text, text) from public, anon, authenticated;
revoke execute on function public.dem_afectados(uuid) from public, anon, authenticated;
revoke execute on function public.dem_avisar_asamblea(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.dem_ocupado(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function public.dem_cuida_recurso(public.os_recursos, uuid) from public, anon, authenticated;
revoke execute on function public.dem_es_gestor(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.dem_es_miembro(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.dem_ve_votacion(text, text, boolean, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.dem_ve_asamblea(uuid, uuid) from public, anon, authenticated;
-- Las usan las reglas de lectura (RLS), así que la sesión tiene que poder ejecutarlas.
revoke execute on function public.dem_soy_miembro(text, text) from public, anon;
grant execute on function public.dem_soy_miembro(text, text) to authenticated;
revoke execute on function public.dem_veo_votacion(text, text, boolean, uuid) from public, anon;
grant execute on function public.dem_veo_votacion(text, text, boolean, uuid) to authenticated;
revoke execute on function public.dem_veo_asamblea(uuid) from public, anon;
grant execute on function public.dem_veo_asamblea(uuid) to authenticated;
-- Con sesión.
revoke execute on function public.votacion_crear(jsonb) from public, anon;
grant execute on function public.votacion_crear(jsonb) to authenticated;
revoke execute on function public.votacion_votar(uuid, jsonb, text) from public, anon;
grant execute on function public.votacion_votar(uuid, jsonb, text) to authenticated;
revoke execute on function public.votacion_votantes(uuid) from public, anon;
grant execute on function public.votacion_votantes(uuid) to authenticated;
revoke execute on function public.votacion_sugerir(uuid, jsonb) from public, anon;
grant execute on function public.votacion_sugerir(uuid, jsonb) to authenticated;
revoke execute on function public.votacion_opcion(uuid, text) from public, anon;
grant execute on function public.votacion_opcion(uuid, text) to authenticated;
revoke execute on function public.votacion_cerrar(uuid, boolean) from public, anon;
grant execute on function public.votacion_cerrar(uuid, boolean) to authenticated;
revoke execute on function public.dem_agenda() from public, anon;
grant execute on function public.dem_agenda() to authenticated;
revoke execute on function public.votaciones_mias(int) from public, anon;
grant execute on function public.votaciones_mias(int) to authenticated;
revoke execute on function public.gov_notificar_afectados(uuid) from public, anon;
revoke execute on function public.dem_avisar_cambio() from public, anon, authenticated;
revoke execute on function public.dem_avisar_grupo_ia() from public, anon, authenticated;
grant execute on function public.gov_notificar_afectados(uuid) to authenticated;
revoke execute on function public.dem_contar_afectados(text, text, text[]) from public, anon;
grant execute on function public.dem_contar_afectados(text, text, text[]) to authenticated;
revoke execute on function public.asamblea_convocar(jsonb) from public, anon;
grant execute on function public.asamblea_convocar(jsonb) to authenticated;
revoke execute on function public.asamblea_ver(uuid) from public, anon;
grant execute on function public.asamblea_ver(uuid) to authenticated;
revoke execute on function public.asambleas_de(text, text, uuid, uuid) from public, anon;
grant execute on function public.asambleas_de(text, text, uuid, uuid) to authenticated;
revoke execute on function public.asamblea_responder(uuid, text) from public, anon;
grant execute on function public.asamblea_responder(uuid, text) to authenticated;
revoke execute on function public.asamblea_cambiar(uuid, jsonb) from public, anon;
grant execute on function public.asamblea_cambiar(uuid, jsonb) to authenticated;
revoke execute on function public.recurso_guardar(jsonb) from public, anon;
grant execute on function public.recurso_guardar(jsonb) to authenticated;
revoke execute on function public.recurso_usar(uuid, jsonb) from public, anon;
grant execute on function public.recurso_usar(uuid, jsonb) to authenticated;
revoke execute on function public.recurso_resolver(uuid, text) from public, anon;
grant execute on function public.recurso_resolver(uuid, text) to authenticated;
revoke execute on function public.recurso_anotar(uuid, text, jsonb) from public, anon;
grant execute on function public.recurso_anotar(uuid, text, jsonb) to authenticated;
revoke execute on function public.recursos_de(text, text) from public, anon;
grant execute on function public.recursos_de(text, text) to authenticated;
-- Abiertas a propósito a quien no tiene cuenta: la pantalla de un evento enseña una votación PÚBLICA (solo leer).
revoke execute on function public.votacion_ver(uuid) from public;
grant execute on function public.votacion_ver(uuid) to anon, authenticated;
revoke execute on function public.votaciones_de(text, text, int) from public;
grant execute on function public.votaciones_de(text, text, int) to anon, authenticated;
revoke execute on function public.votacion_papeletas(uuid) from public;
grant execute on function public.votacion_papeletas(uuid) to anon, authenticated;

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['os_votaciones', 'os_asambleas', 'os_recursos'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
