-- Reversa de 20270102180000_democracia_en_todo.sql. BORRA las votaciones, asambleas y recursos creados con ella.
drop function if exists public.recursos_de(text, text), public.recurso_anotar(uuid, text, jsonb), public.recurso_resolver(uuid, text), public.recurso_usar(uuid, jsonb), public.recurso_guardar(jsonb), public.dem_ocupado(uuid, timestamptz, timestamptz, uuid), public.dem_cuida_recurso(public.os_recursos, uuid);
drop table if exists public.os_recurso_notas, public.os_recurso_usos, public.os_recursos;
drop function if exists public.asamblea_cambiar(uuid, jsonb), public.asamblea_responder(uuid, text), public.asambleas_de(text, text, uuid, uuid), public.asamblea_ver(uuid), public.asamblea_convocar(jsonb), public.dem_avisar_asamblea(uuid, text, text);
drop table if exists public.os_asamblea_asistencia, public.os_asambleas;
drop trigger if exists dem_avisar_cambio on public.proposals;
do $$ begin if to_regclass('public.group_ai_proposals') is not null then drop trigger if exists dem_avisar_grupo_ia on public.group_ai_proposals; end if; end $$;
drop function if exists public.dem_avisar_cambio(), public.dem_avisar_grupo_ia();
drop function if exists public.dem_veo_asamblea(uuid), public.dem_ve_asamblea(uuid, uuid), public.dem_contar_afectados(text, text, text[]), public.gov_notificar_afectados(uuid), public.dem_afectados(uuid);
drop table if exists public.os_avisos_democracia;
drop function if exists public.votacion_cerrar(uuid, boolean), public.votacion_opcion(uuid, text), public.votacion_sugerir(uuid, jsonb), public.votacion_papeletas(uuid), public.votacion_votantes(uuid), public.votacion_votar(uuid, jsonb, text), public.votaciones_mias(int), public.dem_agenda(), public.votaciones_de(text, text, int), public.votacion_ver(uuid), public.votacion_crear(jsonb);
drop table if exists public.os_votacion_papeletas, public.os_votacion_votos, public.os_votacion_opciones, public.os_votaciones;
drop function if exists public.dem_soy_miembro(text, text), public.dem_veo_votacion(text, text, boolean, uuid), public.dem_ve_votacion(text, text, boolean, uuid, uuid), public.dem_mismo_espacio(text, text, text, text), public.dem_miembros(text, text), public.dem_es_gestor(text, text, uuid), public.dem_es_miembro(text, text, uuid);
