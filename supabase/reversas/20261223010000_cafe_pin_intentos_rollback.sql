-- Reversa de 20261223010000_cafe_pin_intentos.sql
-- Las funciones del café que la migración pasó a VOLATILE se quedan así: no cambia lo que
-- devuelven, y volver a STABLE solo haría falta para optimizar consultas.

-- 1) cafe_ops_ok recupera su código original desde la copia; conserva sus permisos.
do $restaura$
declare
  v_copia oid := to_regprocedure('public.cafe_ops_ok_sin_tope(text,text)');
begin
  if v_copia is null then
    raise notice 'No hay copia de cafe_ops_ok: nada que restaurar';
    return;
  end if;
  execute regexp_replace(
    pg_get_functiondef(v_copia),
    '^CREATE OR REPLACE FUNCTION public\.cafe_ops_ok_sin_tope\(',
    'CREATE OR REPLACE FUNCTION public.cafe_ops_ok(');
  drop function public.cafe_ops_ok_sin_tope(text, text);
end;
$restaura$;

-- 2) Quita el consumo de stock con PIN. La versión (p_zone, p_uses) no se tocó: sigue solo
--    para service_role, como la dejó la parte B del 22-12.
drop function if exists public.cafe_stock_consume(text, text, jsonb);

-- 3) Quita el contador de fallos (solo guarda intentos recientes, ningún dato del café).
drop table if exists public.cafe_pin_fallos;
