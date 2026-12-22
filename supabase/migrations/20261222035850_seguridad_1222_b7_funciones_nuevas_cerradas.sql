-- B7 (auditoría de seguridad del 22-12, aprobado por Maggasukha): las funciones NUEVAS dejan de nacer abiertas a visitantes.
-- No toca ninguna función que ya existe (los privilegios por defecto solo cuentan para lo que se cree a partir de ahora;
-- `create or replace` sobre una función existente conserva sus permisos).
-- Cada migración que cree una función tiene que decir a quién la abre, por ejemplo:
--   grant execute on function public.mi_funcion(int) to authenticated;
--   grant execute on function public.mi_funcion(int) to anon;   -- solo si debe usarla un visitante sin sesión

-- 1) Global: lo que cree el rol postgres deja de ser ejecutable por PUBLIC (el permiso que Postgres da por defecto).
alter default privileges for role postgres revoke execute on functions from public;

-- 2) Esquema public: deshace el permiso por defecto de Supabase para visitantes (anon).
--    authenticated y service_role lo conservan.
alter default privileges for role postgres in schema public revoke execute on functions from anon;
