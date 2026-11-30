do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'limpiar_relevo_eventos';
  end if;
end;
$$;
drop function if exists public.limpiar_relevo_eventos(int);
