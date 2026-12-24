-- Prueba de 20261224200000_nodos_starseed.sql en una base vacía: psql -v ON_ERROR_STOP=1 -f supabase/pruebas/nodos_starseed.sql
-- Primero corre la de la cartera, que crea los usuarios a, b y c y deja el interruptor general encendido.
\ir semillas_cartera.sql
create table if not exists public.wallets (user_id uuid primary key, semillas numeric default 0, granos jsonb default '{}', updated_at timestamptz default now());
create table if not exists public.grain_types (id text primary key, name text, color text, seeds_per_100g numeric);
insert into public.grain_types values ('cafe', 'Café', null, 12), ('cacao', 'Cacao', null, 200);
\ir ../migrations/20261224200000_nodos_starseed.sql
\ir ../migrations/20261224200000_nodos_starseed.sql
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
insert into public.semillas_pruebas (cuenta) values ('00000000-0000-0000-0000-0000000000f1');
insert into public.wallets values ('00000000-0000-0000-0000-0000000000f1', 0, '{"cafe": 1000, "Cacao": 300}'), ('00000000-0000-0000-0000-0000000000f2', 0, '{"cafe": 1000, "cacao": 300}');
insert into public.starseed_nodos (id, nombre, pais, region, url, huella, activo) values
  ('a1', 'A1', 'México', 'qro', 'https://nodo.example.org', encode(sha256(convert_to(repeat('k', 40), 'UTF8')), 'hex'), true),
  ('otro', 'Otro', 'México', 'qro', 'https://otro.example.org', encode(sha256(convert_to(repeat('z', 40), 'UTF8')), 'hex'), true);

-- Nadie entra por donde no debe.
set role anon;
select debe_fallar('select public.semillas_comprar(100, ''clave-0001'')', 'permission denied');
select debe_fallar('select public.starseed_mis_nodos()', 'permission denied');
select debe_fallar($q$select public.nodo_cuenta('a1', 'mala', '00000000-0000-0000-0000-0000000000f1')$q$, 'nodo no reconocido');
select debe_fallar($q$select public.nodo_latido('a1', repeat('z', 40), '{}')$q$, 'nodo no reconocido');
select debe_fallar($q$select public.starseed_nodo_de('a1', repeat('k', 40))$q$, 'permission denied');
set role authenticated;
select debe_fallar('select * from public.starseed_nodos', 'permission denied');
select debe_fallar('insert into public.semillas_pruebas (cuenta) values (gen_random_uuid())', 'permission denied');
select debe_fallar($q$select public.semillas_dar('00000000-0000-0000-0000-0000000000f1', 'comprada', 5, null, 'x', true)$q$, 'permission denied');

-- Otra cuenta no ve el nodo ni compra.
set prueba.uid = '00000000-0000-0000-0000-0000000000f2';
do $$ begin assert starseed_mis_nodos() = '[]'; assert not (semillas_mi_cartera()->>'prueba')::boolean; end $$;
select debe_fallar('select public.semillas_comprar(100, ''clave-0001'')', 'todavía no están disponibles');
select debe_fallar('select public.semillas_contratar(''raiz'')', 'todavía no están disponibles');
select debe_fallar('select public.starseed_autorizar_nodo(''a1'', 50)', 'no está disponible');
select debe_fallar('select public.semillas_cambiar_granos(''cafe'', 100, ''clave-0001'')', 'todavía no está disponible');

-- La de prueba: compra suelta, repetida sin duplicar, y cuatro planes.
set prueba.uid = '00000000-0000-0000-0000-0000000000f1';
do $$ declare c jsonb; begin
  assert semillas_comprar(250, 'clave-0001') = 250; assert semillas_comprar(250, 'clave-0001') = 250;
  c := semillas_mi_cartera();
  assert (c->>'saldo')::numeric = 250; assert jsonb_array_length(c->'compras') = 1; assert (c#>>'{compras,0,usd}')::numeric = 2.5;
  assert jsonb_array_length(c->'planes') = 4; assert (c#>>'{planes,3,usd}')::numeric = 100; assert (c->'tarifa'->>'vcpuHora')::numeric = 1.5;
  perform semillas_contratar('raiz'); perform semillas_contratar('raiz');
  assert (semillas_mi_cartera()->>'saldo')::numeric = 1250, 'el plan se entrega una vez al mes';
  perform semillas_contratar('galaxia');
  c := semillas_mi_cartera();
  assert (c->>'saldo')::numeric = 10250, 'subir da la diferencia';
  assert (select (x->>'usd')::numeric from jsonb_array_elements(c->'compras') x where x->>'concepto' = 'galaxia') = 90, 'y cuesta la diferencia';
  perform semillas_contratar('brote'); perform semillas_contratar(null); perform semillas_contratar('galaxia');
  assert (semillas_mi_cartera()->>'saldo')::numeric = 10250, 'ir y volver no da más';
end $$;
select debe_fallar('select public.semillas_comprar(300, ''clave-0001'')', 'ya se usó');
select debe_fallar('select public.semillas_comprar(0, ''clave-0002'')', 'entre 1 y');
select debe_fallar('select public.semillas_comprar(''NaN'', ''clave-0002'')', 'entre 1 y');

-- Granos: con su cambio, su tope mensual compartido y sin tocar la cartera del Café en la simulación.
do $$ begin
  assert semillas_cambiar_granos('cafe', 500, 'granos-001') = 60; assert semillas_cambiar_granos('cafe', 500, 'granos-001') = 60;
  assert semillas_cambiar_granos('cacao', 200, 'granos-002') = 400;
  assert (semillas_mi_cartera()#>>'{cafe,usado}')::numeric = 460;
end $$;
select debe_fallar('select public.semillas_cambiar_granos(''cacao'', 100, ''granos-003'')', 'máximo mensual');
select debe_fallar('select public.semillas_cambiar_granos(''cafe'', 501, ''granos-004'')', 'no tienes tantos');
select debe_fallar('select public.semillas_cambiar_granos(''cafe'', -5, ''granos-005'')', 'más que cero');
select debe_fallar('select public.semillas_cambiar_granos(''NaN'', ''NaN'', ''granos-006'')', 'no existe');
reset role;
do $$ begin assert (select granos->>'cafe' from wallets where user_id = '00000000-0000-0000-0000-0000000000f1')::numeric = 1000; end $$;

-- Cambiar un precio no toca lo ya comprado.
insert into public.semillas_precios values ('suelta', now() - interval '1 second', 0.02);
set role authenticated;
do $$ begin perform semillas_comprar(100, 'clave-0009');
  assert (select sum((x->>'usd')::numeric) from jsonb_array_elements(semillas_mi_cartera()->'compras') x where x->>'concepto' = 'suelta') = 4.5; end $$;

-- El nodo: sin autorización no cobra; con ella, dentro del tope; solo cierra lo suyo.
set role anon;
do $$ begin assert not (nodo_cuenta('a1', repeat('k', 40), '00000000-0000-0000-0000-0000000000f1')->>'permitida')::boolean; end $$;
select debe_fallar($q$select public.nodo_reservar('a1', repeat('k', 40), '00000000-0000-0000-0000-0000000000f1', 'contenedor', 5, 'h1')$q$, 'no ha autorizado');
set role authenticated;
select public.starseed_autorizar_nodo('a1', 20);
do $$ begin assert jsonb_array_length(starseed_mis_nodos()) = 2; end $$;
set role anon;
do $$ declare k text := repeat('k', 40); f uuid := '00000000-0000-0000-0000-0000000000f1'; r uuid; begin
  assert (nodo_latido('a1', k, '{"vcpu":1}')->>'ramGbHora')::numeric = 1;
  assert (nodo_cuenta('a1', k, f)->>'simulada')::boolean;
  r := nodo_reservar('a1', k, f, 'contenedor', 5, 'h1');
  assert r = nodo_reservar('a1', k, f, 'contenedor', 5, 'h1'), 'repetir no aparta dos veces';
  assert jsonb_array_length(nodo_abiertas('a1', k)) = 1; assert jsonb_array_length(nodo_abiertas('otro', repeat('z', 40))) = 0;
  perform debe_fallar(format($q$select public.nodo_liquidar('otro', repeat('z', 40), %L, 5)$q$, r), 'no es de este nodo');
  assert nodo_liquidar('a1', k, r, 1.25) = 1.25; assert nodo_liquidar('a1', k, r, 5) = 1.25;
  perform debe_fallar(format($q$select public.nodo_reservar('a1', repeat('k', 40), %L, 'ia', 19, 'h2')$q$, f), 'límite de gasto de este nodo');
  perform debe_fallar(format($q$select public.nodo_reservar('a1', repeat('k', 40), %L, 'votos', 1, 'h3')$q$, f), 'servicio desconocido');
end $$;
reset role;
-- Lo simulado y lo real no se mezclan.
do $$ declare f uuid := '00000000-0000-0000-0000-0000000000f1'; begin
  perform debe_fallar(format('select public.semillas_reservar(%L, ''ia'', 1, ''real'')', f), 'suficientes');
  perform debe_fallar('select public.semillas_reservar(''00000000-0000-0000-0000-0000000000f2'', ''ia'', 1, ''sim'', ''a1'', true)', 'no es de prueba');
  perform semillas_dar(f, 'regalo', 7, now() + interval '1 day', 'real-1');
  perform semillas_reservar(f, 'ia', 7, 'real');
  assert not exists (select 1 from semillas_reserva_lotes x join semillas_lotes l on l.id = x.lote join semillas_reservas r on r.id = x.reserva where l.simulada <> r.simulada);
  perform cuadra(f);
end $$;
-- El cambio real de Granos, con su interruptor: aquí sí se descuentan.
update public.semillas_ajustes set cambio_granos = true;
set role authenticated;
set prueba.uid = '00000000-0000-0000-0000-0000000000f2';
do $$ begin assert semillas_cambiar_granos('cacao', 100, 'granos-101') = 200; assert semillas_cambiar_granos('cafe', 100, 'granos-102') = 12; end $$;
reset role;
do $$ begin assert (select (granos->>'cacao')::numeric = 200 and (granos->>'cafe')::numeric = 900 from wallets where user_id = '00000000-0000-0000-0000-0000000000f2'); end $$;
select 'nodos_starseed: bien';
