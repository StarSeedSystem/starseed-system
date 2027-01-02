-- Prueba de 20270102190000_hub_ayudas.sql en un Postgres 16 VACÍO y local (nunca en la base real), desde la raíz del repo:
--   psql -q -t -A -f supabase/tests/hub_ayudas.sql
\set ON_ERROR_STOP 1
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('is_anonymous', coalesce(nullif(current_setting('t.anon',true),''),'false')) $$;
grant usage on schema auth, public to anon, authenticated; grant execute on all functions in schema auth to anon, authenticated;
create table public.recipe_preps(recipe_id uuid,user_id uuid,dia date); create table public.recipes_community(id uuid,user_id uuid);
\i supabase/migrations/20261224100000_semillas_cartera.sql
\i supabase/migrations/20261224200000_nodos_starseed.sql
\i supabase/migrations/20270102190000_hub_ayudas.sql
\i supabase/migrations/20270102190000_hub_ayudas.sql
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
create function pg_temp.falla(q text, espera text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm like '%'||espera||'%' then return; end if; raise exception 'otro error: % (esperaba %)', sqlerrm, espera; end;
  raise exception 'tenía que fallar: %', q; end $$;
create function pg_temp.es(a anyelement, b anyelement, q text) returns void language plpgsql as $$ begin if a is distinct from b then raise exception '%: % <> %', q,a,b; end if; raise notice 'ok %', q; end $$;
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set C '''00000000-0000-0000-0000-00000000000c'''
\set D '''{"title":"Huerto","description":"Regar","urgency":"Medio","date":"2027-01-02","tags":["eco"],"malo":"<x>"}'''
set role authenticated;
select pg_temp.falla('select public.hub_ver()','iniciar sesión');
select set_config('t.uid',:A,false), set_config('t.anon','true',false);
select pg_temp.falla('select public.hub_ver()','iniciar sesión');
select set_config('t.anon','',false);
select public.hub_publicar('rec-1','Ana',:D::jsonb);
select pg_temp.falla('select * from public.hub_ayudas','permission denied');
select pg_temp.falla('select public.hub_entregar(auth.uid())','permission denied');
select pg_temp.falla($$select public.hub_publicar('rec-2','Ana','{"title":"x"}')$$,'descripción');
select pg_temp.falla($$select public.hub_ayudar('rec-1','Ana','x',true)$$,'propia petición');
select set_config('t.uid',:B,false);
select pg_temp.es(public.hub_ver()#>>'{solicitudes,0,datos,title}','Huerto'::text,'B ve la petición de A');
select pg_temp.es(public.hub_ver()#>'{solicitudes,0,datos,malo}',null::jsonb,'solo campos conocidos');
select pg_temp.falla(format('select public.hub_publicar(%L,%L,%L::jsonb)','rec-1','Beto',:D),'otra persona');
select pg_temp.es(public.hub_ayudar('rec-1','Beto','Riego',false),'apuntada'::text,'B se apunta');
select set_config('t.uid',:A,false);
select public.hub_ver()#>>'{solicitudes,0,ayudas,0,id}' as ay \gset
select pg_temp.falla(format('select public.hub_confirmar(%L,true)',:'ay'),'todavía no ha avisado');
select set_config('t.uid',:B,false);
select pg_temp.es(public.hub_ayudar('rec-1','Beto','Riego',true),'terminada'::text,'B termina');
select pg_temp.es(jsonb_array_length(public.hub_ver()#>'{solicitudes,0,ayudas}'),0,'B no ve la lista de ayudas');
select pg_temp.falla(format('select public.hub_confirmar(%L,true)',:'ay'),'solo confirma');
select set_config('t.uid',:C,false);
select pg_temp.falla(format('select public.hub_confirmar(%L,true)',:'ay'),'solo confirma');
select set_config('t.uid',:A,false);
select pg_temp.es(public.hub_confirmar(:'ay',false),'apuntada'::text,'A dice aún no');
select set_config('t.uid',:B,false); select public.hub_ayudar('rec-1','Beto','Riego',true);
select set_config('t.uid',:A,false);
select pg_temp.es(public.hub_confirmar(:'ay',true),'confirmada'::text,'A confirma');
select public.hub_cerrar('rec-1');
select set_config('t.uid',:C,false);
select pg_temp.es(jsonb_array_length(public.hub_ver()->'solicitudes'),0,'cerrada: C ya no la ve');
select pg_temp.falla($$select public.hub_ayudar('rec-1','Ceci','',false)$$,'cerrada');
select set_config('t.uid',:B,false);
select pg_temp.es(public.hub_ver()->>'porEntregar','1'::text,'apagadas: queda pendiente');
select pg_temp.es(public.hub_recoger_semillas(),0::numeric,'apagadas: no entrega');
select pg_temp.es((public.semillas_mi_cartera()->>'saldo')::numeric,0::numeric,'saldo 0');
reset role; update public.semillas_ajustes set encendidas=true; set role authenticated;
select pg_temp.es(public.hub_recoger_semillas(),10::numeric,'encendidas: entrega 10');
select pg_temp.es(public.hub_recoger_semillas(),0::numeric,'no entrega dos veces');
select pg_temp.es(public.hub_ayudar('rec-1','Beto','',true),'confirmada'::text,'confirmada es definitiva');
select set_config('t.uid',:A,false);
select public.hub_confirmar(:'ay',true);
do $$ declare i int; r jsonb; x text; begin for i in 2..17 loop
  perform set_config('t.uid','00000000-0000-0000-0000-00000000000a',false);
  perform public.hub_publicar('rec-'||i,'Ana','{"title":"t","description":"d","urgency":"Bajo","date":"2027-01-02"}');
  perform set_config('t.uid','00000000-0000-0000-0000-00000000000b',false); perform public.hub_ayudar('rec-'||i,'Beto','',true);
  perform set_config('t.uid','00000000-0000-0000-0000-00000000000a',false);
  select a->>'id' into x from jsonb_array_elements(public.hub_ver()->'solicitudes') s, jsonb_array_elements(s->'ayudas') a where s->>'id'='rec-'||i;
  perform public.hub_confirmar(x::uuid,true); end loop; end $$;
select set_config('t.uid',:B,false);
select pg_temp.es((public.semillas_mi_cartera()->>'saldo')::numeric,150::numeric,'tope del mes: 150');
select pg_temp.es(public.hub_ver()->>'porEntregar','2'::text,'lo que no cabe espera');
reset role; set role anon;
select pg_temp.falla('select public.hub_ver()','permission denied');
reset role; select pg_temp.es((select count(*) from public.semillas_movimientos),15::bigint,'quince altas, ninguna repetida');
