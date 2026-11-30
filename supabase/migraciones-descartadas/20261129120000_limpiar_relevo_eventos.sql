-- SUP1129B · Limpieza del bus `relevo_eventos` (~109.000 filas sin limpieza conocida; plan gratuito = 500 MB de base).
-- NO aplicada: la aplica la dirección con SUP1129A. Borra solo lo viejo (columna `t`), en tandas pequeñas.
create or replace function public.limpiar_relevo_eventos(dias int default 3)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  borradas bigint := 0;
  tanda bigint;
begin
  if dias is null or dias < 1 then
    raise exception 'dias debe ser >= 1';
  end if;
  loop
    delete from public.relevo_eventos
     where id in (
       select id from public.relevo_eventos
        where t < now() - make_interval(days => dias)
        order by t
        limit 5000
     );
    get diagnostics tanda = row_count;
    borradas := borradas + tanda;
    exit when tanda < 5000;
  end loop;
  return borradas;
end;
$$;

-- Solo la clave de servicio (el vigía) y pg_cron la llaman; nunca anon ni authenticated.
revoke all on function public.limpiar_relevo_eventos(int) from public, anon, authenticated;
grant execute on function public.limpiar_relevo_eventos(int) to service_role;

-- Programación diaria (03:23 UTC) SOLO si pg_cron existe. Si no, la llama el vigía una vez al día.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'limpiar_relevo_eventos';
    perform cron.schedule('limpiar_relevo_eventos', '23 3 * * *', $q$select public.limpiar_relevo_eventos(3)$q$);
  end if;
end;
$$;
