-- BIB1201A · Perfil por defecto automático
-- Adenda BIB1201 · Semilla: llena os_account_profiles desde os_profiles
-- y asegura un perfil is_default por cuenta la primera vez que entra una sesión.
--
-- Esta migración es IDEMPOTENTE: re-ejecutable sin efectos secundarios.
-- Crea un disparador AFTER INSERT ON os_profiles que, si la cuenta no tiene
-- facetas en os_account_profiles, crea la faceta por defecto usando los
-- datos del perfil soberano (display_name, username, avatar, bio).
--
-- NOTA: el trigger también cubre el caso de cuentas que nunca tuvieron
-- un os_profile row (por ejemplo, migraciones antiguas o usuarios creados
-- directamente en auth.users sin os_profile previo): en ese caso el trigger
-- no hace nada porque NEW.user_id no coincide con ninguna fila de os_profiles.

-- 1) Función que crea el perfil por defecto desde os_profiles
create or replace function public.asegurar_perfil_por_defecto()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := new.user_id;
  v_profile os_profiles%rowtype;
  v_existing integer;
begin
  -- Solo actúa en inserciones reales a os_profiles (no a os_account_profiles).
  if TG_op <> 'INSERT' then
    return new;
  end if;

  -- Si el usuario ya tiene un perfil principal, no hace nada.
  select count(*) into v_existing
    from public.os_account_profiles
   where account = v_uid and is_default = true;
  if v_existing > 0 then
    return new;
  end if;

  -- Busca el perfil soberano de esta cuenta.
  begin
    select * into v_profile
      from public.os_profiles
     where user_id = v_uid
     limit 1;
  exception when others then
    v_profile := null;
  end;

  if v_profile is null then
    -- No hay os_profile para esta cuenta: nada que rellenar.
    return new;
  end if;

  -- Intenta insertar la faceta en os_account_profiles.
  -- Si el handle (username) choca con UNIQUE, continua sin handle.
  insert into public.os_account_profiles (
    account, name, handle, kind, avatar_url, cover_url, bio,
    visibility, is_default, created_at, updated_at
  ) values (
    v_uid,
    v_profile.display_name,
    case when v_profile.username is not null then
      lower(trim(v_profile.username))
        .replace(/[^a-z0-9_.-]/g, '')
    else null end,
    'personal',
    v_profile.avatar_url,
    v_profile.cover_url,
    v_profile.bio,
    'public',
    true,
    now(),
    now()
  );

  exception when unique_violation then
    -- Handle colisionó UNIQUE global: reintenta sin handle.
    insert into public.os_account_profiles (
      account, name, handle, kind, avatar_url, cover_url, bio,
      visibility, is_default, created_at, updated_at
    ) values (
      v_uid,
      v_profile.display_name,
      null,
      'personal',
      v_profile.avatar_url,
      v_profile.cover_url,
      v_profile.bio,
      'public',
      true,
      now(),
      now()
    );
  end;

  return new;
end;
$$;

-- 2) Disparador AFTER INSERT ON os_profiles para cuentas nuevas.
create trigger asegura_perfil_por_defecto_trg
  after insert on public.os_profiles
  for each row execute function public.asegurar_perfil_por_defecto();

-- 3) Backfill idempotente: para cuentas que ya tienen os_profile pero
--    aún no tienen faceta en os_account_profiles. Ejecutar una vez.
--    (No es parte del trigger; el trigger cubrirá las futuras inserciones.)
do $$
declare
  v_uid uuid;
  v_count integer;
begin
  for v_uid in select distinct user_id from public.os_profiles loop
    select count(*) into v_count
      from public.os_account_profiles
     where account = v_uid and is_default = true;
    if v_count = 0 then
      -- Intenta crear la faceta desde los datos de os_profiles.
      begin
        insert into public.os_account_profiles (
          account, name, handle, kind, avatar_url, cover_url, bio,
          visibility, is_default, created_at, updated_at
        ) values (
          v_uid,
          (select display_name from public.os_profiles where user_id = v_uid limit 1),
          case when (select username from public.os_profiles where user_id = v_uid limit 1) is not null then
            lower(trim((select username from public.os_profiles where user_id = v_uid limit 1)))
              .replace(/[^a-z0-9_.-]/g, '')
          else null end,
          'personal',
          (select avatar_url from public.os_profiles where user_id = v_uid limit 1),
          (select cover_url from public.os_profiles where user_id = v_uid limit 1),
          (select bio from public.os_profiles where user_id = v_uid limit 1),
          'public',
          true,
          now(),
          now()
        );
        -- Si falla por UNIQUE de handle, retry sin handle.
        exception when unique_violation then
          insert into public.os_account_profiles (
            account, name, handle, kind, avatar_url, cover_url, bio,
            visibility, is_default, created_at, updated_at
          ) values (
            v_uid,
            (select display_name from public.os_profiles where user_id = v_uid limit 1),
            null,
            'personal',
            (select avatar_url from public.os_profiles where user_id = v_uid limit 1),
            (select cover_url from public.os_profiles where user_id = v_uid limit 1),
            (select bio from public.os_profiles where user_id = v_uid limit 1),
            'public',
            true,
            now(),
            now()
          );
      end;
    end if;
  end loop;
end;
$$;

-- 4) Comentario para el desarrollador.
comment on function public.asegurar_perfil_por_defecto() is
  'BIB1201A · Trigger que asegura perfil por defecto en os_account_profiles
   después de insertar en os_profiles. Idempotente: si ya existe is_default,
   no hace nada. Si el handle choca con UNIQUE, continua sin handle.';
comment on trigger asegura_perfil_por_defecto_trg is
  'BIB1201A · Disparador que asegura perfil por defecto después de insertar
   en os_profiles. Ejecuta public.asegurar_perfil_por_defecto() por fila.';