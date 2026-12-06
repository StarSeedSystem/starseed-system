-- ═══════════════════════════════════════════════════════════════════════════════
-- MetaGenesis · motores múltiples (2026-12-06)
-- ───────────────────────────────────────────────────────────────────────────
-- La tabla `metagenesis_motor` (fila única, id=1) se queda para compatibilidad:
-- las apps ya instaladas la siguen leyendo. Esta tabla NUEVA permite que varios
-- motores (Mac, A1, Oracle, contenedores…) publiquen su URL y laten
-- independientemente. El cliente lee TODAS las filas encendidas, las SONDEA a
-- la vez y se queda con la que contesta (empate → latido más reciente).
--
--   · Clave primaria: `maquina` (nombre corto, p. ej. «Mac-de-Alex», «A1», «oracle-01»).
--   · La LEEN solo los miembros de MetaGenesis (es_metagenesis()). Nadie más
--     sabe ni que existen URLs: las URLs nunca se imprimen ni se guardan en otro sitio.
--   · La ESCRIBE solo la clave de servicio (cada motor). Sin políticas de escritura.
--   · La URL tiene que ser https y sin ruta; el navegador además exige que sea
--     de *.trycloudflare.com (o hosts de NEXT_PUBLIC_METAGENESIS_MOTOR_HOSTS) antes
--     de mandarle un token.
--
-- Contrato: architecture/metagenesis-remoto-tunel.md (actualizado 2026-12-06)
-- SOP:      architecture/metagenesis-remoto-tunel.md
-- Idempotente. Requiere 20261010090000_metagenesis_accesos.sql (es_metagenesis).
-- La tabla vieja `metagenesis_motor` NO se toca: conviven las dos.
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.metagenesis_motores (
  maquina        text PRIMARY KEY CHECK (char_length(maquina) <= 64),
  -- URL pública del túnel (https://<algo>.trycloudflare.com), o NULL si está apagado.
  url            text CHECK (url IS NULL OR (char_length(url) <= 200 AND url ~ '^https://[a-z0-9-]+(\.[a-z0-9-]+)+$')),
  -- Este motor dice que está levantado y contesta.
  encendido      boolean NOT NULL DEFAULT false,
  -- Último momento en que ESTE motor comprobó, POR SU TÚNEL, que contesta.
  ultimo_latido  timestamptz,
  -- Cuándo se levantó el túnel actual de este motor.
  arrancado_en   timestamptz,
  -- Tipo de motor: «mac» | «a1» | «oracle» | «contenedor» | «otro».
  tipo           text CHECK (tipo IS NULL OR tipo IN ('mac','a1','oracle','contenedor','otro')),
  -- Por qué está apagado o sin latido, en palabras («túnel caído, relanzando»…).
  motivo         text CHECK (motivo IS NULL OR char_length(motivo) <= 200),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.metagenesis_motores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS metagenesis_motores_ver ON public.metagenesis_motores;
CREATE POLICY metagenesis_motores_ver ON public.metagenesis_motores
  FOR SELECT TO authenticated
  USING (public.es_metagenesis((SELECT auth.uid())));
-- Sin políticas de INSERT/UPDATE/DELETE: solo la clave de servicio (que salta la RLS) escribe.

REVOKE ALL ON public.metagenesis_motores FROM PUBLIC;
REVOKE ALL ON public.metagenesis_motores FROM anon;
REVOKE ALL ON public.metagenesis_motores FROM authenticated;
GRANT SELECT ON public.metagenesis_motores TO authenticated;
GRANT ALL ON public.metagenesis_motores TO service_role;

-- Comprobación a mano (como miembro ve todas las filas encendidas; como cualquier otra cuenta, 0):
-- SELECT maquina, url, encendido, ultimo_latido, tipo, motivo FROM public.metagenesis_motores WHERE encendido;
