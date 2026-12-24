-- Deshace 20261224200000_nodos_starseed.sql. Para volver del todo atrás, aplica después la reversa de la cartera
-- (20261224100000_semillas_cartera_rollback.sql), que borra lotes, reservas e historial.
drop function if exists public.nodo_abiertas(text, text), public.nodo_liquidar(text, text, uuid, numeric),
  public.nodo_reservar(text, text, uuid, text, numeric, text), public.nodo_cuenta(text, text, uuid), public.nodo_latido(text, text, jsonb),
  public.starseed_nodo_de(text, text), public.starseed_autorizar_nodo(text, numeric), public.starseed_mis_nodos(),
  public.semillas_cambiar_granos(text, numeric, text), public.semillas_mis_granos(), public.semillas_contratar(text), public.semillas_comprar(numeric, text),
  public.semillas_mi_cartera(), public.semillas_traer_cafe(), public.semillas_cafe_del_mes(uuid, boolean), public.semillas_plan_del_mes(uuid),
  public.semillas_reservar(uuid, text, numeric, text, text, boolean), public.semillas_dar(uuid, text, numeric, timestamptz, text, boolean),
  public.semillas_precio(text), public.semillas_tarifa(), public.semillas_es_prueba(uuid);
drop table if exists public.starseed_permisos, public.starseed_nodos, public.semillas_cambios, public.semillas_compras, public.semillas_contratos,
  public.semillas_precios, public.semillas_tarifas, public.semillas_planes, public.semillas_pruebas;
