-- ════════════════════════════════════════════════════════════════════════════
-- NEU1128B — ID único de aparato, único en TODA la red StarSeed (aparato_ids).
-- NO APLICAR sin que la dirección lo ordene (con el visto bueno de Maggasukha)
-- Reversa: supabase/reversas/20261128120000_aparato_ids_rollback.sql (FUERA de esta carpeta a propósito:
-- aquí todo se aplica solo) · no toca ninguna tabla existente
-- ----------------------------------------------------------------------------
-- «El id del aparato debe ser único en toda la red StarSeed para cada aparato y
-- puede ser cualquiera, editable.» El ID se GUARDA como lo escribió la persona
-- (id_visible) y se COMPARA en forma canónica (id_canonico): NFKC, minúsculas,
-- sin espacios en los extremos y espacios internos a guion. Misma regla que
-- `idCanonico` en src/lib/neurons/id-unico-red.ts: si cambia una, cambia la otra.
-- Reglas: de 1 a 40 caracteres, cualquier letra, número o emoji; solo se rechazan
-- los caracteres de control y los ids reservados del sistema.
-- Privacidad: nadie lee filas ajenas. `aparato_id_libre` solo dice sí/no.
-- ════════════════════════════════════════════════════════════════════════════

-- Forma canónica (igual que el cliente). Inmutable: la usan la tabla y las funciones.
CREATE OR REPLACE FUNCTION public.aparato_id_canonico(p_id text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT regexp_replace(
           regexp_replace(lower(normalize(coalesce(p_id, ''), NFKC)), '^\s+|\s+$', '', 'g'),
           '\s+', '-', 'g')
$$;

CREATE TABLE IF NOT EXISTS public.aparato_ids (
  id_canonico text PRIMARY KEY,
  id_visible  text NOT NULL,
  owner       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sync_id     text NOT NULL,
  neurona_id  uuid NULL,
  creado      timestamptz NOT NULL DEFAULT now(),
  visto       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT aparato_ids_largo_chk
    CHECK (char_length(id_visible) BETWEEN 1 AND 40 AND char_length(id_canonico) BETWEEN 1 AND 120),
  CONSTRAINT aparato_ids_sin_control_chk
    CHECK (id_visible !~ '[[:cntrl:]]'),
  CONSTRAINT aparato_ids_canonico_chk
    CHECK (id_canonico = public.aparato_id_canonico(id_visible)),
  CONSTRAINT aparato_ids_sync_chk
    CHECK (char_length(sync_id) BETWEEN 1 AND 120)
);

-- Un aparato (sync_id) de una cuenta tiene UN solo ID a la vez.
CREATE UNIQUE INDEX IF NOT EXISTS aparato_ids_owner_sync_idx
  ON public.aparato_ids (owner, sync_id);

ALTER TABLE public.aparato_ids ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.aparato_ids FROM anon;
REVOKE ALL ON public.aparato_ids FROM authenticated;
-- Solo lectura y borrado de las filas propias. Escribir (reservar o renombrar) SOLO por reservar_aparato_id,
-- que aplica los ids reservados, el tope de frecuencia y el tope de filas por cuenta.
GRANT SELECT, DELETE ON public.aparato_ids TO authenticated;

-- Cada quien lee y borra SOLO sus filas.
DROP POLICY IF EXISTS aparato_ids_select ON public.aparato_ids;
CREATE POLICY aparato_ids_select ON public.aparato_ids
  FOR SELECT TO authenticated USING (owner = auth.uid());

-- Sin política de INSERT ni de UPDATE: ni con permisos se podría escribir directamente.
DROP POLICY IF EXISTS aparato_ids_insert ON public.aparato_ids;
DROP POLICY IF EXISTS aparato_ids_update ON public.aparato_ids;

DROP POLICY IF EXISTS aparato_ids_delete ON public.aparato_ids;
CREATE POLICY aparato_ids_delete ON public.aparato_ids
  FOR DELETE TO authenticated USING (owner = auth.uid());

-- ¿Está libre? Solo sí/no: no revela de quién es. Los ids reservados del sistema nunca están libres.
CREATE OR REPLACE FUNCTION public.aparato_id_libre(p_id text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_canon text := public.aparato_id_canonico(p_id);
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  IF char_length(btrim(coalesce(p_id, ''))) NOT BETWEEN 1 AND 40
     OR p_id ~ '[[:cntrl:]]'
     OR v_canon = ANY (ARRAY['admin','root','system','sistema','genesis','metagenesis','poligenesis',
       'protogenesis','starseed','astraura','aurora','neurona','aparato','todos','all','null',
       'undefined','default','mesh','red','servidor','server','localhost','yo','me']) THEN
    RETURN false;
  END IF;
  RETURN NOT EXISTS (SELECT 1 FROM public.aparato_ids WHERE id_canonico = v_canon);
END
$$;

-- Reserva atómica (también para RENOMBRAR): el aparato (owner, sync_id) cambia su ID al nuevo, o devuelve
-- ok=false con motivo y NO toca nada. Idempotente: repetir la misma llamada deja lo mismo.
-- Motivos: 'ocupado' · 'invalido' · 'reservado' · 'demasiado-rapido' · 'tope-cuenta' · 'sin-sesion'.
-- Topes: 10 reservas por minuto y cuenta; 200 aparatos con ID por cuenta.
CREATE OR REPLACE FUNCTION public.reservar_aparato_id(p_id text, p_sync text, p_neurona uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_visible text := btrim(coalesce(p_id, ''));
  v_canon   text := public.aparato_id_canonico(p_id);
  v_max_filas constant int := 200;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'sin-sesion');
  END IF;
  IF char_length(v_visible) NOT BETWEEN 1 AND 40
     OR v_visible ~ '[[:cntrl:]]'
     OR coalesce(char_length(btrim(p_sync)), 0) NOT BETWEEN 1 AND 120 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'invalido');
  END IF;
  IF v_canon = ANY (ARRAY['admin','root','system','sistema','genesis','metagenesis','poligenesis',
       'protogenesis','starseed','astraura','aurora','neurona','aparato','todos','all','null',
       'undefined','default','mesh','red','servidor','server','localhost','yo','me']) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'reservado');
  END IF;

  -- Freno de frecuencia (por cuenta).
  IF (SELECT count(*) FROM public.aparato_ids WHERE owner = v_uid AND visto > now() - interval '1 minute') >= 10 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'demasiado-rapido');
  END IF;

  -- Tope de filas por cuenta (un aparato que ya tiene fila puede cambiar de ID siempre).
  IF NOT EXISTS (SELECT 1 FROM public.aparato_ids WHERE owner = v_uid AND sync_id = p_sync)
     AND (SELECT count(*) FROM public.aparato_ids WHERE owner = v_uid) >= v_max_filas THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tope-cuenta');
  END IF;

  -- ¿Lo tiene OTRO? (otro dueño u otro aparato de la misma cuenta). Si es de este mismo aparato, no cuenta.
  IF EXISTS (SELECT 1 FROM public.aparato_ids
              WHERE id_canonico = v_canon AND (owner <> v_uid OR sync_id <> p_sync)) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'ocupado');
  END IF;

  -- Alta o RENOMBRADO en un solo paso: la fila del aparato (owner, sync_id) se crea o cambia de ID.
  INSERT INTO public.aparato_ids (id_canonico, id_visible, owner, sync_id, neurona_id)
  VALUES (v_canon, v_visible, v_uid, p_sync, p_neurona)
  ON CONFLICT (owner, sync_id) DO UPDATE
    SET id_canonico = EXCLUDED.id_canonico,
        id_visible  = EXCLUDED.id_visible,
        neurona_id  = EXCLUDED.neurona_id,
        visto       = now();
  RETURN jsonb_build_object('ok', true, 'id', v_visible);
EXCEPTION
  WHEN unique_violation THEN
    -- Carrera por la clave primaria: otra cuenta tomó ese ID justo ahora.
    RETURN jsonb_build_object('ok', false, 'motivo', 'ocupado');
END
$$;

REVOKE ALL ON FUNCTION public.aparato_id_libre(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reservar_aparato_id(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aparato_id_libre(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reservar_aparato_id(text, text, uuid) TO authenticated;
