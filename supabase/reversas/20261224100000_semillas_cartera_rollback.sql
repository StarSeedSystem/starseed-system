-- Deshace 20261224100000_semillas_cartera.sql. BORRA carteras e historial: no usar con saldos reales.
drop function if exists public.semillas_traer_cafe();
drop function if exists public.semillas_poner_tope(text, text, numeric);
drop function if exists public.semillas_mi_cartera();
drop function if exists public.semillas_caducar();
drop function if exists public.semillas_liquidar(uuid, numeric);
drop function if exists public.semillas_reservar(uuid, text, numeric, text);
drop function if exists public.semillas_dar(uuid, text, numeric, timestamptz, text);
drop function if exists public.semillas_turno(uuid);
drop table if exists public.semillas_topes, public.semillas_movimientos, public.semillas_reserva_lotes, public.semillas_reservas, public.semillas_lotes, public.semillas_ajustes;
drop function if exists public.semillas_historial_fijo();
