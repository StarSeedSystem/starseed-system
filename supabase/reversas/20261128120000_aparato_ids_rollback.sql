-- Reversa de NEU1128B (20261128120000_aparato_ids.sql).
-- NO APLICAR sin que la dirección lo ordene. Vive en supabase/reversas/ y NO en supabase/migrations/
-- para que ninguna herramienta lo aplique solo como una migración más.
-- Solo borra lo que creó esa migración; no toca ninguna tabla existente.
-- Al caer las funciones, el cliente detecta que no existen y vuelve a funcionar como antes.
DROP FUNCTION IF EXISTS public.reservar_aparato_id(text, text, uuid);
DROP FUNCTION IF EXISTS public.aparato_id_libre(text);
DROP TABLE IF EXISTS public.aparato_ids;
DROP FUNCTION IF EXISTS public.aparato_id_canonico(text);
