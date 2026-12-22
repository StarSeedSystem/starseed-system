-- REP1222B · IA pública entre personas con cuenta (architecture/reparto-modelos-malla-1222.md §3 y §4)
--
-- QUÉ: presenta a quien pregunta con un nodo que ofrece su IA. Por aquí solo pasan los datos para abrir un canal
-- directo y cifrado entre los dos aparatos (WebRTC); la pregunta y la respuesta NUNCA llegan al servidor.
--   · Hace falta haber iniciado sesión: todo va por funciones que miran auth.uid(); las tablas están cerradas.
--   · Tope por persona: 40 preguntas al día. Tope por nodo: el suyo, en su propia puerta.
--   · Ninguna de las dos partes ve la cuenta de la otra.
--   · Los datos de conexión llevan direcciones de internet: se vacían al usarse y a los dos minutos.
-- Idempotente. Reversión: supabase/reversas/20261224010000_ia_publica_rollback.sql

create table if not exists public.ia_publica_nodos (
  id uuid primary key default gen_random_uuid(),
  dueno uuid not null references auth.users(id) on delete cascade,
  aparato text not null check (length(aparato) between 1 and 80),
  visto timestamptz not null default now(),
  unique (dueno, aparato)
);
create index if not exists ia_publica_nodos_visto_idx on public.ia_publica_nodos (visto);

create table if not exists public.ia_publica_sesiones (
  id uuid primary key default gen_random_uuid(),
  solicitante uuid not null references auth.users(id) on delete cascade,
  nodo uuid not null references public.ia_publica_nodos(id) on delete cascade,
  oferta text,
  respuesta text,
  creada timestamptz not null default now()
);
create index if not exists ia_publica_sesiones_solicitante_idx on public.ia_publica_sesiones (solicitante, creada);
create index if not exists ia_publica_sesiones_nodo_idx on public.ia_publica_sesiones (nodo, creada);

alter table public.ia_publica_nodos enable row level security;
alter table public.ia_publica_sesiones enable row level security;
revoke all on public.ia_publica_nodos, public.ia_publica_sesiones from anon, authenticated;

-- Este aparato ofrece su IA (se repite cada pocos minutos mientras siga ofreciéndola).
create or replace function public.ia_publica_ofrecer(p_aparato text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'hay que iniciar sesión'; end if;
  delete from public.ia_publica_nodos where dueno = auth.uid() and visto < now() - interval '7 days';
  if (select count(*) from public.ia_publica_nodos where dueno = auth.uid() and aparato <> p_aparato) >= 10 then
    raise exception 'demasiados nodos';
  end if;
  insert into public.ia_publica_nodos (dueno, aparato) values (auth.uid(), p_aparato)
  on conflict (dueno, aparato) do update set visto = now()
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.ia_publica_retirar(p_nodo uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.ia_publica_nodos where id = p_nodo and dueno = auth.uid();
$$;

-- Elige el nodo ajeno con menos trabajo reciente y le deja la propuesta de conexión.
create or replace function public.ia_publica_pedir(p_oferta text)
returns table (sesion uuid, nodo uuid) language plpgsql security definer set search_path = '' as $$
declare v_nodo uuid; v_sesion uuid;
begin
  if auth.uid() is null then raise exception 'hay que iniciar sesión'; end if;
  if p_oferta is null or length(p_oferta) > 20000 then raise exception 'propuesta no válida'; end if;
  -- Una a la vez por persona: si no, dos llamadas juntas se saltarían el tope.
  perform pg_advisory_xact_lock(hashtextextended('ia_publica:' || auth.uid()::text, 0));
  delete from public.ia_publica_sesiones s where s.creada < now() - interval '1 day';
  update public.ia_publica_sesiones s set oferta = null, respuesta = null
   where s.creada < now() - interval '2 minutes' and (s.oferta is not null or s.respuesta is not null);
  if (select count(*) from public.ia_publica_sesiones s where s.solicitante = auth.uid()) >= 40 then
    raise exception 'cupo del día';
  end if;
  select n.id into v_nodo
    from public.ia_publica_nodos n
   where n.visto > now() - interval '6 minutes' and n.dueno <> auth.uid()
   order by (select count(*) from public.ia_publica_sesiones s where s.nodo = n.id and s.creada > now() - interval '5 minutes'), random()
   limit 1;
  if v_nodo is null then return; end if;
  insert into public.ia_publica_sesiones (solicitante, nodo, oferta) values (auth.uid(), v_nodo, p_oferta) returning id into v_sesion;
  return query select v_sesion, v_nodo;
end $$;

-- El nodo recoge lo que le han propuesto; cada propuesta se entrega una sola vez.
create or replace function public.ia_publica_recoger(p_nodo uuid)
returns table (sesion uuid, oferta text) language plpgsql security definer set search_path = '' as $$
begin
  update public.ia_publica_nodos n set visto = now() where n.id = p_nodo and n.dueno = auth.uid();
  if not found then return; end if;
  return query
    with tomadas as (
      select s.id, s.oferta from public.ia_publica_sesiones s
       where s.nodo = p_nodo and s.oferta is not null and s.creada > now() - interval '1 minute'
       for update skip locked
    ), vaciadas as (
      update public.ia_publica_sesiones s set oferta = null from tomadas t where s.id = t.id
    )
    select t.id, t.oferta from tomadas t;
end $$;

create or replace function public.ia_publica_responder(p_sesion uuid, p_respuesta text)
returns void language sql security definer set search_path = '' as $$
  update public.ia_publica_sesiones s set respuesta = p_respuesta
    from public.ia_publica_nodos n
   where s.id = p_sesion and n.id = s.nodo and n.dueno = auth.uid() and length(p_respuesta) <= 20000;
$$;

create or replace function public.ia_publica_leer(p_sesion uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  select s.respuesta into v from public.ia_publica_sesiones s where s.id = p_sesion and s.solicitante = auth.uid() for update;
  if v is not null then update public.ia_publica_sesiones s set respuesta = null where s.id = p_sesion; end if;
  return v;
end $$;

-- Una orden por función: la guardia test_migraciones_funciones_1222.py solo lee la primera de una lista.
revoke all on function public.ia_publica_ofrecer(text) from public, anon;
revoke all on function public.ia_publica_retirar(uuid) from public, anon;
revoke all on function public.ia_publica_pedir(text) from public, anon;
revoke all on function public.ia_publica_recoger(uuid) from public, anon;
revoke all on function public.ia_publica_responder(uuid, text) from public, anon;
revoke all on function public.ia_publica_leer(uuid) from public, anon;
grant execute on function public.ia_publica_ofrecer(text) to authenticated;
grant execute on function public.ia_publica_retirar(uuid) to authenticated;
grant execute on function public.ia_publica_pedir(text) to authenticated;
grant execute on function public.ia_publica_recoger(uuid) to authenticated;
grant execute on function public.ia_publica_responder(uuid, text) to authenticated;
grant execute on function public.ia_publica_leer(uuid) to authenticated;
