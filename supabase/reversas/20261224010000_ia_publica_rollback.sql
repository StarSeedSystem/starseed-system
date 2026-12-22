-- Reversión de 20261224010000_ia_publica.sql (solo guarda presentaciones de paso; no se pierde nada de nadie)
drop function if exists public.ia_publica_ofrecer(text), public.ia_publica_retirar(uuid), public.ia_publica_pedir(text),
  public.ia_publica_recoger(uuid), public.ia_publica_responder(uuid, text), public.ia_publica_leer(uuid);
drop table if exists public.ia_publica_sesiones;
drop table if exists public.ia_publica_nodos;
