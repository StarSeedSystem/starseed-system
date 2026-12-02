-- ════════════════════════════════════════════════════════════════════════════
-- BIB1201A · Perfil por defecto automático (2026-12-01 18:00:00)
-- ─────────────────────────────────────────────────────────────────────────────
-- Diagnóstico: `os_account_profiles` está vacía para todas las cuentas,
-- pero los perfiles reales viven en `os_profiles` (handle, display_name,
-- avatar_url, bio, visibility = public, bio, is_default).
-- 
-- Solución: rellenar `os_account_profiles` con facetas por defecto y
-- crear una faceta automáticamente cuando se inserte un nuevo registro
-- en `os_profiles` (AFTER INSERT).
-- ════════════════════════════════════════════════════════════════════════════

-- 1. Rellenar facetas faltantes para cuentas existentes
-- Cada cuenta con un registro en os_profiles pero sin facetas en
-- os_account_profiles recibe una faceta por defecto.
INSERT INTO public.os_account_profiles (
    id,
    account,
    handle,
    name,
    kind,
    avatar_url,
    cover_url,
    bio,
    visibility,
    is_default,
    created_at,
    updated_at
)
SELECT
    gen_random_uuid() as id,
    p.user_id as account,
    NULL as handle,  -- NULL para evitar conflictos UNIQUE si ya existe un handle
    COALESCE(p.display_name, p.username, 'Sin nombre') as name,
    'personal' as kind,
    p.avatar_url,
    p.cover_url,
    COALESCE(p.bio, '') as bio,
    'public' as visibility,
    true as is_default,
    p.updated_at as created_at,
    p.updated_at as updated_at
FROM public.os_profiles p
WHERE NOT EXISTS (
    SELECT 1 FROM public.os_account_profiles ap
    WHERE ap.account = p.user_id
);

-- Comentario opcional (documenta el propósito)
COMMENT ON COLUMN public.os_account_profiles.is_default IS
    'BIB1201A: Perfil principal creado automáticamente desde os_profiles si no existe faceta.';

-- 2. Trigger AFTER INSERT ON os_profiles
-- Crea automáticamente una faceta cuando se inserta un nuevo registro en os_profiles.
-- El trigger está preparado para aplicar; la dirección lo hará después de revisarlo.
--
-- CREATE OR REPLACE FUNCTION public.create_default_facet_on_os_profile()
-- RETURNS trigger
-- LANGUAGE plpgsql
-- AS $$
-- BEGIN
--     IF NOT EXISTS (
--         SELECT 1 FROM public.os_account_profiles
--         WHERE account = NEW.user_id
--     ) THEN
--         INSERT INTO public.os_account_profiles (
--             id,
--             account,
--             handle,
--             name,
--             kind,
--             avatar_url,
--             cover_url,
--             bio,
--             visibility,
--             is_default,
--             created_at,
--             updated_at
--         ) VALUES (
--             gen_random_uuid(),
--             NEW.user_id,
--             NULL,  -- Sin handle, se deduce en el cliente
--             COALESCE(NEW.display_name, NEW.username, 'Sin nombre'),
--             'personal',
--             NEW.avatar_url,
--             NEW.cover_url,
--             COALESCE(NEW.bio, ''),
--             'public',
--             true,
--             NEW.updated_at,
--             NEW.updated_at
--         );
--     END IF;
--     RETURN NEW;
-- END;
-- $$;

-- DROP TRIGGER IF EXISTS on_os_profiles_insert_facet ON public.os_profiles;
-- CREATE TRIGGER on_os_profiles_insert_facet
--     AFTER INSERT ON public.os_profiles
--     FOR EACH ROW
--     EXECUTE FUNCTION public.create_default_facet_on_os_profile();

-- ════════════════════════════════════════════════════════════════════════════
-- Pendiente de aplicación por la dirección:
-- - Revisar trigger create_default_facet_on_os_profile() 
-- - Aplicar trigger AFTER INSERT ON os_profiles
-- ════════════════════════════════════════════════════════════════════════════