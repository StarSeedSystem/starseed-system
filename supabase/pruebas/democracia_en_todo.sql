-- Prueba de 20270102180000_democracia_en_todo.sql en una base vacía: psql -v ON_ERROR_STOP=1 -f supabase/pruebas/democracia_en_todo.sql
-- ana, bea y caro son del grupo «huerto»; dani pidió entrar y nadie ha aprobado; eva no es de nada.
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute 'create role ' || r; end if;
  end loop;
end $$;
create schema if not exists auth;
create table auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prueba.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || x)::uuid from unnest(array['a', 'b', 'c', 'd', 'e']) x;
create table public.os_groups (id uuid primary key default gen_random_uuid(), slug text, name text, owner_id uuid);
create table public.os_pages (id uuid primary key default gen_random_uuid(), slug text, name text, owner_id uuid);
create table public.os_events (id uuid primary key default gen_random_uuid(), slug text, title text, owner_id uuid);
create table public.os_memberships (user_id uuid, group_slug text, role text, primary key (user_id, group_slug));
create table public.os_dm_members (thread_id uuid, user_id uuid);
create table public.profiles (id uuid primary key default gen_random_uuid(), user_id uuid);
create table public.proposals (id uuid primary key default gen_random_uuid(), scope text, scope_ref text, author uuid, title text, description text, status text default 'open', params jsonb default '{}');
create table public.group_members (group_id uuid, member uuid);
create table public.group_ai_proposals (id uuid primary key default gen_random_uuid(), group_id uuid, author uuid, title text);
create table public.proposal_notifications (id uuid primary key default gen_random_uuid(), proposal_id uuid, user_id uuid, kind text, message text, seen boolean, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, kind text, title text, body text, link text, seen boolean, created_at timestamptz default now());
create function public.is_dm_member(_thread uuid, _uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.os_dm_members where thread_id = _thread and user_id = _uid) $$;
create function public.gov_resolve_slug(p_ref text) returns text language sql stable as $$ select coalesce((select slug from public.os_groups where id::text = p_ref), p_ref) $$;
insert into public.os_groups (slug, name, owner_id) values ('huerto', 'Huerto vecinal', '00000000-0000-0000-0000-00000000000a'), ('coro', 'Coro', '00000000-0000-0000-0000-00000000000e');
insert into public.os_memberships values ('00000000-0000-0000-0000-00000000000a', 'huerto', 'owner'), ('00000000-0000-0000-0000-00000000000b', 'huerto', 'miembro'),
  ('00000000-0000-0000-0000-00000000000c', 'huerto', 'miembro'), ('00000000-0000-0000-0000-00000000000d', 'huerto', 'pending'), ('00000000-0000-0000-0000-00000000000b', 'coro', 'miembro');
insert into public.profiles (user_id) select id from auth.users;
insert into public.os_dm_members values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a'), ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000b');

\ir ../migrations/20270102180000_democracia_en_todo.sql
\ir ../migrations/20270102180000_democracia_en_todo.sql

create function public.debe_fallar(q text, porque text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || porque || '%' then raise exception 'falló por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'debía fallar: %', q;
end $$;
create function public.soy(x text) returns void language sql as $$ select set_config('prueba.uid', case when x = '' then '' else '00000000-0000-0000-0000-00000000000' || x end, false) $$;
-- el id de la n-ésima opción
create function public.op(v uuid, n int) returns text language sql as $$ select (votacion_ver(v)->'opciones'->n->>'id') $$;
create table public.t (k text primary key, v uuid); grant all on public.t to authenticated, anon;
create function public.id(x text) returns uuid language sql as $$ select v from public.t where k = x $$;

-- 1. Nadie toca las tablas ni las funciones internas.
set role authenticated; select soy('a');
select debe_fallar('select * from os_votacion_votos', 'permission denied');
select debe_fallar('select * from os_votacion_papeletas', 'permission denied');
select debe_fallar('update os_votaciones set titulo = ''x''', 'permission denied');
select debe_fallar('select * from dem_miembros(''group'', ''huerto'')', 'permission denied');
select debe_fallar('select dem_es_miembro(''group'', ''huerto'', auth.uid())', 'permission denied');
select debe_fallar('select * from dem_afectados(gen_random_uuid())', 'permission denied');
set role anon;
select debe_fallar('select votacion_crear(''{}'')', 'permission denied');
select debe_fallar('select votacion_votar(gen_random_uuid(), ''{}'')', 'permission denied');

-- 2. Nivel «miembros»: solo el grupo, un voto por cuenta, se puede cambiar; pendiente y ajena fuera.
set role authenticated; select soy('a');
insert into t select 'u', votacion_crear('{"titulo":"¿Qué plantamos?","tipo":"unica","nivel":"miembros","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"Tomate"},{"texto":"Maíz"}]}');
do $$ declare v jsonb; begin
  v := votacion_votar(id('u'), jsonb_build_object(op(id('u'), 0), 1)); assert (v->>'participantes')::int = 1 and (v->>'censo')::int = 3, v::text;
  v := votacion_votar(id('u'), jsonb_build_object(op(id('u'), 1), 1)); assert (v->>'participantes')::int = 1, 'cambiar no duplica';
  assert (v->'opciones'->0->>'votos')::int = 0 and (v->'opciones'->1->>'votos')::int = 1;
end $$;
select debe_fallar($q$select votacion_votar(id('u'), jsonb_build_object(op(id('u'),0),1, op(id('u'),1),1))$q$, 'una sola');
select debe_fallar($q$select votacion_votar(id('u'), jsonb_build_object(op(id('u'),0),50))$q$, 'una sola');
select debe_fallar($q$select votacion_votar(id('u'), jsonb_build_object(gen_random_uuid()::text,1))$q$, 'no válido');
select debe_fallar($q$select votacion_votar(id('u'), jsonb_build_object(op(id('u'),0),-1))$q$, 'no válido');
select soy('d'); do $$ begin assert votacion_ver(id('u')) is null, 'pendiente no ve'; assert (select count(*) from os_votaciones) = 0, 'ni por la tabla'; end $$;
select debe_fallar($q$select votacion_votar(id('u'), '{}')$q$, 'no es para ti');
select debe_fallar('select votacion_crear(''{"titulo":"x","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"a"},{"texto":"b"}]}'')', 'forma parte');
select soy('b'); do $$ begin assert (select count(*) from os_votaciones) = 1; assert (select count(*) from votacion_votantes(id('u'))) = 1; end $$;
select debe_fallar($q$select votacion_cerrar(id('u'))$q$, 'quien lleva');
select soy('a'); do $$ begin assert votacion_cerrar(id('u'))->>'estado' = 'cerrada'; end $$;
select debe_fallar($q$select votacion_votar(id('u'), '{}')$q$, 'cerrada');

-- 3. Nivel «secreta»: nadie ve nada hasta el cierre, no se repite, y las papeletas no llevan cuenta.
insert into t select 's', votacion_crear(jsonb_build_object('titulo','Tesorería','tipo','unica','nivel','secreta','ambito','group','ambito_ref','huerto','resultados','siempre','cierra', now() + interval '1 day','opciones','[{"texto":"Ana"},{"texto":"Bea"}]'::jsonb));
select debe_fallar($q$select votacion_crear('{"titulo":"x","tipo":"unica","nivel":"secreta","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"a"},{"texto":"b"}]}')$q$, 'fecha de cierre');
select debe_fallar($q$select votacion_votar(id('s'), jsonb_build_object(op(id('s'),0),1))$q$, 'comprobante');
do $$ declare v jsonb; begin
  v := votacion_votar(id('s'), jsonb_build_object(op(id('s'), 0), 1), repeat('a', 64));
  assert (v->>'participantes')::int = 1 and v->'opciones'->0->'votos' = 'null' and v->'mi_voto' = 'null' and not (v->>'puedo_votar')::boolean, v::text;
  assert (select count(*) from votacion_papeletas(id('s'))) = 0 and (select count(*) from votacion_votantes(id('s'))) = 0;
end $$;
select debe_fallar($q$select votacion_votar(id('s'), jsonb_build_object(op(id('s'),1),1), repeat('b', 64))$q$, 'Ya votaste');
select debe_fallar($q$select votacion_cerrar(id('s'))$q$, 'en su fecha');
reset role; update os_votaciones set cierra = now() - interval '1 second' where id = id('s'); set role authenticated;
do $$ begin assert (select count(*) from votacion_papeletas(id('s'))) = 1; assert (votacion_ver(id('s'))->'opciones'->0->>'votos')::int = 1; end $$;
reset role; do $$ begin assert (select contenido from os_votacion_votos where votacion_id = id('s')) is null, 'la fila con nombre no guarda el voto'; end $$; set role authenticated;

-- 4. Nivel «importante»: 48 h, mayoría reforzada, quórum y resultado al cerrar, lo pida o no quien la abre.
select debe_fallar($q$select votacion_crear(jsonb_build_object('titulo','x','tipo','si_no','nivel','importante','ambito','group','ambito_ref','huerto','cierra', now() + interval '1 hour'))$q$, '48 horas');
select debe_fallar($q$select votacion_crear(jsonb_build_object('titulo','x','tipo','si_no','nivel','importante','cierra', now() + interval '3 days'))$q$, 'necesita un grupo');
insert into t select 'i', votacion_crear(jsonb_build_object('titulo','Comprar el terreno','tipo','si_no','nivel','importante','ambito','group','ambito_ref','huerto','umbral',10,'quorum',0,'resultados','siempre','cierra', now() + interval '3 days'));
do $$ declare v jsonb := votacion_ver(id('i')); begin assert (v->>'umbral')::int = 60 and (v->>'quorum')::int = 2 and v->>'resultados' = 'al_cerrar' and jsonb_array_length(v->'opciones') = 3, v::text; end $$;

-- 5. Cada tipo comprueba su voto.
insert into t select 'r', votacion_crear('{"titulo":"Orden","tipo":"ranking","nivel":"rapida","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"a"},{"texto":"b"},{"texto":"c"}]}');
select debe_fallar($q$select votacion_votar(id('r'), jsonb_build_object(op(id('r'),0),1, op(id('r'),1),1))$q$, 'sin repetir');
do $$ declare v jsonb := votacion_votar(id('r'), jsonb_build_object(op(id('r'), 2), 1, op(id('r'), 0), 2)); begin assert (v->'opciones'->2->>'suma')::int = 3 and (v->'opciones'->0->>'suma')::int = 2, v::text; end $$;
insert into t select 'p', votacion_crear('{"titulo":"Presupuesto","tipo":"reparto","nivel":"rapida","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"a"},{"texto":"b"}]}');
select debe_fallar($q$select votacion_votar(id('p'), jsonb_build_object(op(id('p'),0),99))$q$, '100 puntos');
select votacion_votar(id('p'), jsonb_build_object(op(id('p'), 0), 70, op(id('p'), 1), 30)) is not null;
insert into t select 'q', votacion_crear('{"titulo":"Intensidad","tipo":"cuadratica","nivel":"rapida","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"a"},{"texto":"b"}]}');
select debe_fallar($q$select votacion_votar(id('q'), jsonb_build_object(op(id('q'),0),9, op(id('q'),1),5))$q$, '100 créditos');
select votacion_votar(id('q'), jsonb_build_object(op(id('q'), 0), 8, op(id('q'), 1), 6)) is not null;
insert into t select 'n', votacion_crear('{"titulo":"Notas","tipo":"puntuacion","nivel":"rapida","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"a"},{"texto":"b"}]}');
select debe_fallar($q$select votacion_votar(id('n'), jsonb_build_object(op(id('n'),0),6))$q$, '1 a 5');

-- 6. Turnos: el cupo no se pasa.
insert into t select 'h', votacion_crear('{"titulo":"Turnos","tipo":"turnos","nivel":"miembros","ambito":"group","ambito_ref":"huerto","opciones":[{"texto":"Mañana","cupo":1},{"texto":"Tarde","cupo":2}]}');
select votacion_votar(id('h'), jsonb_build_object(op(id('h'), 0), 1)) is not null; select soy('b');
select debe_fallar($q$select votacion_votar(id('h'), jsonb_build_object(op(id('h'),0),1))$q$, 'completo');
select votacion_votar(id('h'), jsonb_build_object(op(id('h'), 1), 1)) is not null;

-- 7. Música en directo: proponer, votar, poner, y la pantalla sin cuenta solo mira.
select soy('a');
insert into t select 'm', votacion_crear('{"titulo":"¿Qué suena?","tipo":"cola","tema":"musica","nivel":"abierta","ambito":"group","ambito_ref":"huerto"}');
select soy('e');
do $$ declare v jsonb; begin
  v := votacion_sugerir(id('m'), '{"texto":"Sol","detalle":"Luna Nueva","enlace":"https://ejemplo.org/sol"}'); assert jsonb_array_length(v->'opciones') = 1 and (v->'opciones'->0->>'mia')::boolean;
  v := votacion_votar(id('m'), jsonb_build_object(op(id('m'), 0), 1)); assert (v->'opciones'->0->>'votos')::int = 1;
end $$;
select debe_fallar($q$select votacion_sugerir(id('m'), '{"texto":"sol","detalle":"luna nueva"}')$q$, 'ya está');
select debe_fallar($q$select votacion_sugerir(id('m'), '{"texto":"X","enlace":"javascript:alert(1)"}')$q$, 'check');
select debe_fallar($q$select votacion_sugerir(id('m'), '{"texto":"X","enlace":"//malo.org"}')$q$, 'check');
select debe_fallar($q$select votacion_opcion(op(id('m'),0)::uuid, 'sonando')$q$, 'quien lleva');
set role anon; select soy('');
do $$ declare v jsonb := votacion_ver(id('m')); begin assert (v->'opciones'->0->>'votos')::int = 1 and not (v->>'puedo_votar')::boolean and not (v->>'puedo_gestionar')::boolean; assert votacion_ver(id('h')) is null, 'lo del grupo no se ve sin cuenta'; end $$;
set role authenticated; select soy('a');
do $$ begin assert votacion_opcion(op(id('m'), 0)::uuid, 'sonando')->'opciones'->0->>'estado' = 'sonando'; end $$;

-- 8. Chat: solo quien está en el chat.
insert into t select 'c', votacion_crear('{"titulo":"¿Pizza?","tipo":"si_no","ambito":"chat","ambito_ref":"11111111-1111-1111-1111-111111111111"}');
do $$ begin assert (votacion_ver(id('c'))->>'censo')::int = 2 and not (votacion_ver(id('c'))->>'publica')::boolean; end $$;
select soy('c'); do $$ begin assert votacion_ver(id('c')) is null; end $$;
select debe_fallar('select votacion_crear(''{"titulo":"x","tipo":"si_no","ambito":"chat","ambito_ref":"11111111-1111-1111-1111-111111111111"}'')', 'forma parte');

-- 9. Afectados: miembros + etiquetados, una vez cada uno, con su porqué; sin pendientes, sin quien propone; repetir no duplica.
reset role;
insert into proposals (id, scope, scope_ref, author, title, params) values ('22222222-2222-2222-2222-222222222222', 'group', 'huerto', '00000000-0000-0000-0000-00000000000a', 'Riego', '{"political":{"affects":[{"kind":"grupo","slug":"coro"}]}}'),
  ('33333333-3333-3333-3333-333333333333', 'global', null, '00000000-0000-0000-0000-00000000000a', 'Para toda la red', '{}');
set role authenticated; select soy('a');
do $$ begin
  assert gov_notificar_afectados('22222222-2222-2222-2222-222222222222') = 3; assert gov_notificar_afectados('22222222-2222-2222-2222-222222222222') = 0;
  assert dem_contar_afectados('group', 'huerto', array['coro']) = 3;
end $$;
-- Un cambio de texto avisa solo, con tope de tres al día; tocar otra cosa no avisa.
reset role;
update proposals set description = 'v1' where id = '22222222-2222-2222-2222-222222222222';
update proposals set description = 'v2' where id = '22222222-2222-2222-2222-222222222222';
update proposals set params = params where id = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from proposal_notifications where kind = 'info') = 6, 'dos cambios, tres personas'; end $$;
update proposals set title = 'v3' where id = '22222222-2222-2222-2222-222222222222';
update proposals set title = 'v4' where id = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from proposal_notifications where kind = 'info') = 9, 'tope de tres al día'; end $$;
-- Propuestas del estudio de IA de un grupo: se avisa a los demás miembros.
insert into group_members values ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-00000000000a'), ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-00000000000b');
insert into group_ai_proposals (group_id, author, title) values ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-00000000000a', 'Otro modelo');
do $$ begin assert (select array_agg(user_id::text) from notifications where kind = 'propuesta') = array['00000000-0000-0000-0000-00000000000b']; end $$;
set role authenticated;
select soy('c'); select debe_fallar('select gov_notificar_afectados(''22222222-2222-2222-2222-222222222222'')', 'Solo quien propone');
insert into os_avisos_democracia values (auth.uid(), false, '{}');
select debe_fallar('insert into os_avisos_democracia values (''00000000-0000-0000-0000-00000000000b'', false, ''{}'')', 'row-level security');
select soy('a'); do $$ begin assert gov_notificar_afectados('33333333-3333-3333-3333-333333333333') = 3, 'b, d y e; c apagó los de toda la red'; end $$;
reset role; do $$ begin
  assert (select kind from proposal_notifications where proposal_id::text like '2222%' and user_id::text like '%0b' and kind <> 'info') = 'vote_request', 'bea está en los dos: gana el voto';
  assert (select kind || message from proposal_notifications where proposal_id::text like '2222%' and user_id::text like '%0e' and kind <> 'info') like 'affected%Formas parte de Coro%';
  assert not exists (select 1 from proposal_notifications where proposal_id::text like '2222%' and user_id::text like '%0d');
end $$;
insert into proposals (id, scope, author, title) select ('44444444-4444-4444-4444-44444444444' || n)::uuid, 'global', '00000000-0000-0000-0000-00000000000a', 'Otra ' || n from generate_series(1, 3) n;
set role authenticated;
do $$ begin perform gov_notificar_afectados('44444444-4444-4444-4444-444444444441'); perform gov_notificar_afectados('44444444-4444-4444-4444-444444444442'); end $$;
select debe_fallar('select gov_notificar_afectados(''44444444-4444-4444-4444-444444444443'')', 'muchos avisos');
do $$ begin assert (select count(*) from votaciones_de('community', 'huerto')) > 3, 'el mismo espacio con otro nombre de tipo'; end $$;

-- 10. Asamblea de una propuesta: la ven todas las afectadas, con aforo, y se avisa al cambiar.
do $$ declare r jsonb; begin
  r := asamblea_convocar(jsonb_build_object('titulo','Riego en persona','proposal_id','22222222-2222-2222-2222-222222222222','empieza', now() + interval '2 days','lugar','Plaza','aforo',2,'video',true,'enlace_video','/llamada/x?t=y','orden_dia','["Agua","Turnos"]'::jsonb));
  insert into t values ('as', (r->>'id')::uuid); assert (r->>'avisadas')::int = 3, r::text;
end $$;
select debe_fallar($q$select asamblea_convocar(jsonb_build_object('titulo','x','ambito','group','ambito_ref','huerto','empieza', now() - interval '1 day','lugar','Plaza'))$q$, 'más tarde');
select debe_fallar($q$select asamblea_convocar(jsonb_build_object('titulo','x','ambito','group','ambito_ref','huerto','empieza', now() + interval '1 day'))$q$, 'check');
select soy('e'); do $$ begin assert asamblea_responder(id('as'), 'presencial')->>'mi_modo' = 'presencial'; end $$;
select debe_fallar($q$select asamblea_cambiar(id('as'), '{"estado":"cancelada"}')$q$, 'quien convoca');
select soy('b'); select debe_fallar($q$select asamblea_responder(id('as'), 'presencial')$q$, 'completo');
do $$ declare v jsonb := asamblea_responder(id('as'), 'video'); begin assert (v->'cuenta'->>'video')::int = 1 and jsonb_array_length(v->'asistentes') = 3 and v->>'enlace_video' = '/llamada/x?t=y'; end $$;
select soy('d'); do $$ begin assert asamblea_ver(id('as')) is null; assert (select count(*) from os_asambleas) = 0; end $$;
select soy('a'); select asamblea_cambiar(id('as'), '{"lugar":"Casa común"}') is not null;
reset role; do $$ begin assert (select count(*) from notifications where title like 'Cambia la asamblea%') = 3; end $$; set role authenticated;

-- 11. Recursos: el cupo por fechas, la aprobación y las existencias.
insert into t select 'rc', recurso_guardar('{"nombre":"Palas","ambito":"group","ambito_ref":"huerto","total":5,"aprobar":true,"voluntarios":2}');
select soy('b');
do $$ begin
  assert recurso_usar(id('rc'), jsonb_build_object('clase','reserva','cantidad',4,'desde', now() + interval '1 day','hasta', now() + interval '2 days')) = 'pendiente';
  assert recurso_usar(id('rc'), '{"clase":"voluntariado"}') = 'activa';
end $$;
select debe_fallar($q$select recurso_usar(id('rc'), '{"clase":"voluntariado"}')$q$, 'Ya constas');
select debe_fallar($q$select recurso_usar(id('rc'), '{"clase":"salida","cantidad":1}')$q$, 'quien cuida');
select debe_fallar($q$select recurso_resolver((recursos_de('group','huerto')->0->'usos'->1->>'id')::uuid, 'activa')$q$, 'quien cuida');
select soy('a');
do $$ declare u uuid; begin
  select (x->>'id')::uuid into u from jsonb_array_elements(recursos_de('group', 'huerto')->0->'usos') x where x->>'estado' = 'pendiente';
  perform recurso_resolver(u, 'activa');
  assert recurso_usar(id('rc'), '{"clase":"asignacion","cantidad":1}') = 'activa';
  assert (recursos_de('group', 'huerto')->0->>'libre')::numeric = 4, 'hoy solo falta la asignada';
end $$;
select debe_fallar($q$select recurso_usar(id('rc'), jsonb_build_object('clase','reserva','cantidad',1,'desde', now() + interval '30 hours','hasta', now() + interval '31 hours'))$q$, 'No queda tanto');
select recurso_usar(id('rc'), jsonb_build_object('clase','reserva','cantidad',4,'desde', now() + interval '3 days','hasta', now() + interval '4 days')) = 'activa';
select debe_fallar($q$select recurso_usar(id('rc'), '{"clase":"salida","cantidad":1}')$q$, 'No queda tanto');
select debe_fallar($q$select recurso_guardar(jsonb_build_object('id', id('rc'), 'total', 1))$q$, 'asignada o reservada');
select debe_fallar($q$select recurso_anotar(id('rc'), 'mira', '[{"url":"javascript:1"}]')$q$, 'dirección');
select recurso_anotar(id('rc'), 'Falta un mango', '[{"tipo":"archivo","titulo":"foto","url":"https://ejemplo.org/f.png"}]') is not null;
select soy('e'); do $$ begin assert recursos_de('group', 'huerto') is null; assert (select count(*) from os_recursos) = 0; end $$;
reset role; do $$ begin assert (select count(*) from notifications where kind = 'recurso') = 2; end $$;

-- 12. La agenda: solo lo mío; quien no es del espacio no ve nada.
select soy('a'); insert into t select 'ag', votacion_crear(jsonb_build_object('titulo','Agenda','tipo','si_no','nivel','miembros','ambito','group','ambito_ref','huerto','cierra', now() + interval '2 days'));
do $$ begin assert dem_agenda() @> jsonb_build_array(jsonb_build_object('id', id('ag'), 'clase', 'votacion', 'pendiente', true)); end $$;
select soy('e'); do $$ begin assert not dem_agenda() @> jsonb_build_array(jsonb_build_object('id', id('ag'))); end $$;
reset role;

-- 13. La reversa lo quita todo.
\ir ../reversas/20270102180000_democracia_en_todo_rollback.sql
do $$ begin assert not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'dem\_%' or proname like 'votacion%' or proname like 'asamblea%' or proname like 'recurso%')); end $$;
\echo DEMOCRACIA EN TODO: BIEN
