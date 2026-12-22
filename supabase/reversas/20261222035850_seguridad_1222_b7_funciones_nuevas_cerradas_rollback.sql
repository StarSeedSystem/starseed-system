-- Reversa de 20261222035850_seguridad_1222_b7_funciones_nuevas_cerradas.sql: las funciones nuevas vuelven a nacer
-- ejecutables por PUBLIC y por visitantes (anon), como antes del 22-12. Solo afecta a lo que se cree después de correrla.
alter default privileges for role postgres grant execute on functions to public;
alter default privileges for role postgres in schema public grant execute on functions to anon;
