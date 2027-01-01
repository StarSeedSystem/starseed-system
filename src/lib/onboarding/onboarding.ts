"use client";

/**
 * Clasiﬁca el error de una consulta a un servicio en dos tipos:
 *  - 'red': la solicitud no obtuvo respuesta HTTP (fallo de transporte, DNS, conexión, timeout).
 *  - 'indisponible': hay respuesta HTTP y su estado indica que el servicio no puede atender.
 * La regla primera es: nunca afirmar que un servicio está caído ante un error de red.
 */

/** Devuelve 'red' si el error no tiene estatus HTTP, o 'indisponible' si lo tiene (4xx/5xx). */
export function clasificarErrorServicio(error: unknown): "red" | "indisponible" {
  if (!error) return "red";
  // Intenta leer el status en el objeto de error (Supabase, fetch, etc.)
  const err = error as Record<string, unknown>;
  const status = typeof err.status === "number" ? err.status : undefined;
  if (status !== undefined && status >= 400) return "indisponible";
  // Si es un Error de JavaScript sin status numérico, es error de red
  if (error instanceof Error && error.name !== "") return "red";
  // Cualquier otro caso: asumir error de red por seguridad
  return "red";
}

/** Texto legible según la clasificación del error. */
export function textoErrorServicio(error: unknown): string {
  const tipo = clasificarErrorServicio(error);
  if (tipo === "red") return "No se pudo conectar";
  return "El servicio no está disponible ahora";
}

/**
 * Onboarding de StarSeed OS — capa de datos sobre Supabase (RLS por owner/user).
 *
 * Mantiene el estado de la guía de primera ejecución (onboarding_state), la
 * creación de identidad en la red (profiles, @handle único), la dirección
 * StarSeed (starseed_identities, p. ej. algo@star.seed) y el flujo de
 * recuperación/verificación.
 *
 * HONESTIDAD: `@star.seed` es una identidad DENTRO de StarSeed (no hay MX/SMTP
 * externo). La verificación por SMS/WhatsApp queda "pendiente de proveedor";
 * Telegram y el correo externo se registran como intención y se marcan local.
 *
 * Sigue el patrón de lib/aurora/personalities.ts / vaults-panel.tsx.
 */

import { createClient } from "@/utils/supabase/client";
import { ejecutarClaim, exigirSinError, type EstadoClaim, type PasoClaim } from "./claim-profile";

// ── identidad del usuario autenticado ──────────────────────────────────
async function uid(): Promise<string | null> {
  try {
    const sb = createClient();
    const { data } = await sb.auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

// ── tipos ───────────────────────────────────────────────────────────────
export interface OnboardingState {
  owner?: string;
  completed: boolean;
  // (Ola 221) «Saltar por ahora» NO es completar: se guarda como pospuesto
  // para que la guía no se reabra en bucle pero pueda relanzarse a mano.
  skipped?: boolean;
  // (Ola 221) admite null: completar limpia el «pospuesto» limpiando skippedAt.
  // (Ola 221 · T3F) skippedAt alimenta el recordatorio «retoma tu guía»:
  // la decisión (pura) vive en src/lib/onboarding/recordatorio.ts.
  // Auditoría de lectores de `completed` (riesgo 2 de la revisión): gate,
  // /bienvenida y el propio wizard ya miran `skipped`; aurora-setup-center
  // solo DIFIERE su oferta automática cuando completed=false (no reabre la
  // guía), que es exactamente lo deseado para un rito pospuesto.
  skippedAt?: string | null;
  steps: Record<string, unknown>;
  voice_started: boolean;
  updated_at?: string;
}

export const DEFAULT_ONBOARDING: OnboardingState = {
  completed: false,
  steps: {},
  voice_started: false,
};

export type RecoveryMethod = "telegram" | "whatsapp" | "sms";

export interface RecoveryConfig {
  email?: string;
  phone?: string;
  method?: RecoveryMethod;
}

/** Estado de verificación por canal: 'pendiente' | 'verificado' | 'registrado'. */
export type ChannelStatus = "pendiente" | "verificado" | "registrado";

export interface VerifiedMap {
  email?: ChannelStatus;
  telegram?: ChannelStatus;
  whatsapp?: ChannelStatus;
  sms?: ChannelStatus;
}

export interface ClaimProfileInput {
  fullName: string;
  handle: string;
  optional?: {
    avatar_url?: string;
    bio?: string;
    [k: string]: unknown;
  };
}

export interface StarseedIdentity {
  id?: string;
  owner?: string;
  address: string;
  variants: string[];
  recovery: RecoveryConfig;
  verified: VerifiedMap;
}

// ── estado de onboarding (onboarding_state) ──────────────────────────────
export async function getOnboarding(): Promise<OnboardingState> {
  try {
    const owner = await uid();
    if (!owner) return { ...DEFAULT_ONBOARDING };
    const sb = createClient();
    const { data } = await sb
      .from("onboarding_state")
      .select("*")
      .eq("owner", owner)
      .single();
    if (!data) return { ...DEFAULT_ONBOARDING };
    return deFila(data as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_ONBOARDING };
  }
}

/**
 * (Ola 227) Fila de `onboarding_state` → estado. La columna es `skipped_at`
 * (snake_case, como el resto de la tabla); el estado la expone como `skippedAt`.
 */
function deFila(data: Record<string, unknown>): OnboardingState {
  const { skipped_at, ...resto } = data as { skipped_at?: string | null } & Record<string, unknown>;
  return {
    ...DEFAULT_ONBOARDING,
    ...(resto as Partial<OnboardingState>),
    skippedAt: skipped_at ?? null,
    steps: ((data as { steps?: Record<string, unknown> }).steps) || {},
  };
}

/** Marca de sesión «acabo de registrarme» (la pone el acceso; el rito la consume). */
const RECIEN_REGISTRADO_KEY = "starseed.recien.registrado";

export async function saveOnboarding(
  patch: Partial<OnboardingState>,
): Promise<OnboardingState | null> {
  try {
    const owner = await uid();
    if (!owner) return null;
    const sb = createClient();
    // (Ola 227) `skippedAt` NO es columna: la tabla tiene `skipped_at`. Enviar
    // la clave camelCase hacía fallar TODO el upsert (400) y `completed` nunca
    // se guardaba → el portero reabría el rito en bucle tras la ventana de
    // perfil. Se traduce aquí y solo aquí.
    const { skippedAt, ...patchCols } = patch;
    const payload: Record<string, unknown> = {
      owner,
      ...patchCols,
      updated_at: new Date().toISOString(),
    };
    if (skippedAt !== undefined) payload.skipped_at = skippedAt;
    // (Ola 221) Completar de verdad limpia el «pospuesto»: el rito ya no está
    // saltado, está terminado.
    if (patch.completed === true) {
      payload.skipped = false;
      payload.skipped_at = null;
    }
    // (Ola 227) Terminar o posponer el rito consume la marca de «recién
    // registrado»: sin esto, cada recarga de la pestaña (p. ej. el salto al
    // perfil tras la ventana de perfil) volvía a abrir la bienvenida encima de
    // la guía.
    if (patch.completed === true || patch.skipped === true) {
      try { window.sessionStorage.removeItem(RECIEN_REGISTRADO_KEY); } catch { /* sin sessionStorage */ }
    }
    // Adenda 188: `steps` se FUSIONA (shallow) con lo ya guardado — cada paso
    // del wizard escribe su parcela (cerebros, permisos, neurona, last…) sin
    // borrar las de los demás. Antes el upsert reemplazaba el JSON completo.
    if (patch.steps) {
      try {
        const cur = await getOnboarding();
        payload.steps = { ...(cur?.steps ?? {}), ...patch.steps };
      } catch { /* sin lectura previa: se escribe el patch tal cual */ }
    }
    const { data, error } = await sb
      .from("onboarding_state")
      .upsert(payload, { onConflict: "owner" })
      .select("*")
      .single();
    // (Ola 227) Un fallo aquí antes era invisible y dejaba el rito en bucle:
    // se deja rastro en consola para que la próxima vez se vea a la primera.
    if (error) console.warn("[onboarding] no se pudo guardar el estado del rito:", error.message);
    return data ? deFila(data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * (Adenda 191) Guarda SOLO los datos opcionales del perfil (avatar, portada,
 * bio) con un UPDATE directo por user_id — sin re-reclamar nombre/handle.
 * Antes, el paso opcional reutilizaba claimProfile y si el estado del handle
 * llegaba vacío (reanudación, prefill) explotaba con "@handle no válido".
 */
export interface DatosPerfilOpcional {
  avatar_url?: string;
  cover_url?: string;
  bio?: string;
  /** (Adenda 219) Forma y encuadre de la foto de perfil. */
  avatar_marco?: Record<string, unknown> | null;
  /** (Adenda 219) Avatar 3D opcional con sus ajustes. */
  avatar_3d?: Record<string, unknown> | null;
  /** (Ola IMG) Identidad para el espejo público (`os_profiles`), antes la
   *  re-escribía la ventana de perfil con SU PROPIO cliente Supabase. */
  display_name?: string;
  handle?: string;
}

/** Campos del perfil PRIVADO (`profiles`) derivados de los datos: solo los presentes. */
export function camposPerfilPrivado(d: DatosPerfilOpcional): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (d.avatar_url) patch.avatar_url = d.avatar_url;
  if (d.cover_url) patch.cover_url = d.cover_url;
  if (d.bio) patch.bio = d.bio;
  if (d.avatar_marco !== undefined) patch.avatar_marco = d.avatar_marco;
  if (d.avatar_3d !== undefined) patch.avatar_3d = d.avatar_3d;
  return patch;
}

/** Campos del espejo PÚBLICO (`os_profiles`): los privados más nombre y @handle. */
export function camposPerfilPublico(d: DatosPerfilOpcional): Record<string, unknown> {
  const patch = camposPerfilPrivado(d);
  const handle = (d.handle || "").trim();
  if (handle) patch.handle = handle;
  const nombre = (d.display_name || "").trim();
  if (nombre) patch.display_name = nombre;
  return patch;
}

export async function saveProfileOptional(
  optional: DatosPerfilOpcional,
): Promise<{ ok: boolean; error?: string }> {
  const owner = await uid();
  if (!owner) return { ok: false, error: "Necesitas iniciar sesión." };
  const patch = camposPerfilPrivado(optional);
  const publicos = camposPerfilPublico(optional);
  if (Object.keys(publicos).length === 0) return { ok: true };
  try {
    const sb = createClient();
    if (Object.keys(patch).length > 0) {
      const { error } = await sb.from("profiles").update(patch).eq("user_id", owner);
      if (error) return { ok: false, error: error.message };
    }
    // (Adenda 194) Espejo en el perfil PÚBLICO: avatar, portada y bio son lo
    // que se ve en /profile, que lee `os_profiles`. Una sola escritura desde
    // aquí — la ventana ya no repite el client + getUser + espejo.
    await sincronizarPerfilPublico(owner, publicos);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "Error al guardar." };
  }
}

/**
 * (Adenda 194) Espejo en `os_profiles` — el perfil PÚBLICO que sirve
 * /profile/<handle>. Best-effort: si falla, la cuenta ya quedó bien en
 * `profiles` y no se bloquea el rito. Nunca lanza: devuelve el fallo.
 */
export async function sincronizarPerfilPublico(
  owner: string,
  campos: {
    handle?: string; display_name?: string; avatar_url?: string; cover_url?: string; bio?: string;
    avatar_marco?: Record<string, unknown> | null; avatar_3d?: Record<string, unknown> | null;
  },
): Promise<{ error?: { message: string } }> {
  try {
    const sb = createClient();
    const patch: Record<string, unknown> = { user_id: owner, is_default: true, kind: "sovereign" };
    if (campos.avatar_marco !== undefined) patch.avatar_marco = campos.avatar_marco;
    if (campos.avatar_3d !== undefined) patch.avatar_3d = campos.avatar_3d;
    if (campos.handle) { patch.handle = campos.handle; patch.username = campos.handle; }
    if (campos.display_name) patch.display_name = campos.display_name;
    if (campos.avatar_url) patch.avatar_url = campos.avatar_url;
    if (campos.cover_url) patch.cover_url = campos.cover_url;
    if (campos.bio) patch.bio = campos.bio;
    const { error } = await sb.from("os_profiles").upsert(patch, { onConflict: "user_id" });
    return error ? { error: { message: error.message } } : {};
  } catch (e) {
    // El perfil privado ya está guardado; esto es el espejo público.
    return { error: { message: (e as Error)?.message || "Error al guardar el perfil público." } };
  }
}

/**
 * (Adenda 194) Pasos que llevan la identidad interna y su dirección @star.seed
 * al handle REAL elegido. Sin esto quedaba colgado el nombre secundario que el
 * trigger inventaba al crear la cuenta.
 * (SP12317) `starseed_identities` y `account_emails` guardan la MISMA dirección:
 * si la segunda falla, la primera vuelve a su valor anterior.
 */
function pasosIdentidadInterna(owner: string, handle: string): PasoClaim[] {
  const nueva = `${handle}@${STARSEED_DOMAIN}`;
  const sb = createClient();
  type Previa = { id: string; handle: string | null; email_handle: string | null; address: string | null };
  let previas: Previa[] = [];
  return [
    {
      id: "identidad",
      ejecutar: async () => {
        // ¿Esa dirección ya la tiene alguien más? Entonces no se toca nada.
        const ocupada = await sb
          .from("account_emails").select("id,user_id").ilike("address", nueva).limit(1);
        exigirSinError(ocupada);
        const ajena = ((ocupada.data as { user_id?: string }[]) || []).find((r) => r.user_id && r.user_id !== owner);
        if (ajena) return { estado: "omitido", motivo: "direccion-ajena" };
        const antes = await sb.from("starseed_identities")
          .select("id,handle,email_handle,address").eq("owner", owner).eq("kind", "internal");
        exigirSinError(antes);
        previas = (antes.data as Previa[]) || [];
        exigirSinError(await sb.from("starseed_identities")
          .update({ handle, email_handle: handle, address: nueva })
          .eq("owner", owner).eq("kind", "internal"));
        return { estado: "aplicado" };
      },
      deshacer: async () => {
        for (const { id, ...campos } of previas) {
          exigirSinError(await sb.from("starseed_identities").update(campos).eq("id", id).eq("owner", owner));
        }
      },
    },
    {
      id: "correo-interno",
      requiere: "identidad",
      siFallaDeshacer: ["identidad"],
      ejecutar: async () => {
        exigirSinError(await sb.from("account_emails")
          .update({ address: nueva })
          .eq("user_id", owner).eq("kind", "internal"));
        return { estado: "aplicado" };
      },
    },
    {
      // (Adenda 197) Y su DIRECCIÓN PÚBLICA emparejada, la que sirve para recibir
      // correo del resto de internet (`@star.seed` no existe en el DNS mundial).
      // Si la red aún no tiene dominio conectado, esto no hace nada.
      id: "direccion-publica",
      requiere: "correo-interno",
      ejecutar: async () => {
        const dp = await import("@/lib/mail/direccion-publica");
        const r = await dp.asegurarDireccionPublica(nueva);
        if (r.ok) return { estado: "aplicado" };
        if (r.motivo === "sin-dominio") return { estado: "omitido", motivo: r.motivo };
        throw new Error(`Dirección pública: ${r.motivo ?? "error"}`);
      },
    },
  ];
}

/** Deja rastro de lo que no se aplicó: antes estos fallos eran invisibles. */
function avisarPendientes(estado: EstadoClaim): void {
  if (estado.fallos.length === 0) return;
  console.warn("[onboarding] perfil con pasos pendientes:", estado.pendientes, estado.fallos);
}

/** Renombra la identidad interna. Best-effort: nunca lanza; devuelve qué se aplicó. */
export async function renombrarIdentidadInterna(owner: string, handle: string): Promise<EstadoClaim> {
  const estado = await ejecutarClaim(pasosIdentidadInterna(owner, handle));
  avisarPendientes(estado);
  return estado;
}

// ── @handle en la red (profiles) ─────────────────────────────────────────
export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

/** Sanitiza un texto libre a un fragmento válido para handle/local-part. */
export function sanitizeHandle(input: string): string {
  return (input || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // quita diacríticos
    .replace(/[^a-z0-9_]+/g, "_") // no permitidos → _
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
}

export function isValidHandle(handle: string): boolean {
  return HANDLE_RE.test(handle || "");
}

/**
 * ¿Está disponible el @handle en TODA la red? Comprueba `profiles` de forma
 * insensible a mayúsculas. Devuelve false si el formato es inválido.
 */
export async function isHandleAvailable(handle: string): Promise<boolean> {
  const h = (handle || "").trim();
  if (!isValidHandle(h)) return false;
  try {
    const sb = createClient();
    // (Adenda 218) TU PROPIO HANDLE NUNCA ESTÁ «EN USO». El registro ya crea
    // el perfil con el handle derivado del correo; al llegar al paso de
    // identidad y teclear ese mismo handle, la comprobación encontraba la
    // fila del propio usuario y decía «ya está en uso». Alex lo vivió como
    // «no me deja ponerlo». Se excluye al usuario actual de la búsqueda, y
    // se mira también `os_profiles`, que guarda el handle público.
    const { data: auth } = await sb.auth.getUser();
    const yo = auth?.user?.id ?? null;

    let q = sb.from("profiles").select("id,user_id,handle").ilike("handle", h).limit(2);
    if (yo) q = q.neq("user_id", yo);
    const { data } = await q;
    if (((data as { id: string }[]) || []).length > 0) return false;

    let q2 = sb.from("os_profiles").select("user_id,handle").ilike("handle", h).limit(2);
    if (yo) q2 = q2.neq("user_id", yo);
    const { data: d2 } = await q2;
    return (((d2 as { user_id: string }[]) || []).length === 0);
  } catch (e) {
    const tipo = clasificarErrorServicio(e);
    if (tipo === "red") {
      // Error de red: no se pudo conectar, no afirmes que el servicio está caído
      console.warn("[onboarding] no se pudo conectar al comprobar handle (red)");
    } else {
      // Indisponibilidad: respuesta HTTP indicando fallo
      console.warn("[onboarding] indisponibilidad al comprobar handle");
    }
    return false;
  }
}

/** Sugerencias de @handle a partir de nombre completo / handle deseado. */
export function suggestHandles(fullName: string, base?: string): string[] {
  const out: string[] = [];
  const seed = sanitizeHandle(base || fullName || "");
  const parts = (fullName || "")
    .trim()
    .split(/\s+/)
    .map((p) => sanitizeHandle(p))
    .filter(Boolean);
  const first = parts[0] || seed;
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const candidates = [
    seed,
    last ? `${first}_${last}` : "",
    last ? `${first.charAt(0)}_${last}` : "",
    last ? `${first}${last}` : "",
    `${seed}_${Math.floor(10 + Math.random() * 89)}`,
    `${first}_star`,
  ];
  for (const c of candidates) {
    const s = sanitizeHandle(c);
    if (s && isValidHandle(s) && !out.includes(s)) out.push(s);
  }
  return out.slice(0, 5);
}

/**
 * Crea o actualiza la fila `profiles` del usuario (display_name = nombre
 * completo, handle único). Resto de campos opcionales/editables.
 *
 * (SP12317) `ok` sigue significando «la cuenta quedó guardada en `profiles`».
 * `estado` dice además qué pasos se aplicaron y cuáles quedaron pendientes;
 * volver a llamar con los mismos datos los completa sin duplicar nada.
 */
export async function claimProfile(
  input: ClaimProfileInput,
): Promise<{ ok: boolean; error?: string; estado?: EstadoClaim }> {
  const owner = await uid();
  if (!owner) return { ok: false, error: "Necesitas iniciar sesión." };

  const fullName = (input.fullName || "").trim();
  const handle = (input.handle || "").trim().toLowerCase();
  if (!fullName) return { ok: false, error: "El nombre completo es obligatorio." };
  if (!isValidHandle(handle)) {
    return { ok: false, error: "El @handle no es válido (3-20: a-z, 0-9, _)." };
  }

  try {
    const sb = createClient();

    // Comprueba que el handle no esté tomado por OTRO usuario.
    const { data: taken } = await sb
      .from("profiles")
      .select("id,user_id,handle")
      .ilike("handle", handle)
      .limit(1);
    const conflict = ((taken as { user_id?: string }[]) || []).find(
      (r) => r.user_id && r.user_id !== owner,
    );
    if (conflict) {
      return { ok: false, error: "Ese @handle ya está en uso en la red." };
    }

    const optional = input.optional || {};
    const payload: Record<string, unknown> = {
      user_id: owner,
      // (Adenda 194) El enum `profile_type` de la BD solo admite OFFICIAL ·
      // ARTISTIC · ANONYMOUS. Se enviaba "user" y TODO el upsert fallaba con
      // «invalid input value for enum profile_type» — por eso el nombre y el
      // @handle elegidos no llegaban a guardarse y mandaba el que inventó el
      // alta de cuenta. El perfil soberano de una persona es OFFICIAL.
      type: "OFFICIAL",
      handle,
      display_name: fullName,
      ...optional,
    };

    const estado = await ejecutarClaim([
      {
        id: "perfil",
        critico: true,
        ejecutar: async () => {
          exigirSinError(await sb.from("profiles").upsert(payload, { onConflict: "user_id" }));
          return { estado: "aplicado" };
        },
      },
      {
        // (Adenda 194) El PERFIL PÚBLICO vive en `os_profiles`: es la tabla que lee
        // /profile/<handle>. Antes solo se escribía `profiles`, así que toda cuenta
        // nueva aterrizaba en «Perfil no encontrado» con el handle inventado por el
        // trigger. Se sincroniza aquí, con el handle que el usuario SÍ eligió.
        id: "perfil-publico",
        ejecutar: async () => {
          exigirSinError(await sincronizarPerfilPublico(owner, {
            handle,
            display_name: fullName,
            avatar_url: (optional as { avatar_url?: string }).avatar_url,
            cover_url: (optional as { cover_url?: string }).cover_url,
            bio: (optional as { bio?: string }).bio,
          }));
          return { estado: "aplicado" };
        },
      },
      // Y la identidad interna sigue al handle elegido: sin ella quedaba vivo el
      // «nombre secundario» (handle_aleatorio@star.seed) que nadie pidió.
      ...pasosIdentidadInterna(owner, handle),
    ]);
    if (!estado.ok) return { ok: false, error: estado.fallos[0]?.error, estado };
    avisarPendientes(estado);
    return { ok: true, estado };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "Error al guardar el perfil." };
  }
}

// ── dirección StarSeed (starseed_identities) ─────────────────────────────
export const STARSEED_DOMAIN = "star.seed";
const LOCALPART_RE = /^[a-z0-9_.-]{2,32}$/;

/** Sanitiza la parte local de una dirección @star.seed. */
export function sanitizeLocalPart(input: string): string {
  return (input || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_.-]+/g, ".")
    .replace(/\.+/g, ".")
    .replace(/^[.\-_]+|[.\-_]+$/g, "")
    .slice(0, 32);
}

export function isValidStarseedAddress(address: string): boolean {
  const a = (address || "").trim().toLowerCase();
  if (!a.endsWith(`@${STARSEED_DOMAIN}`)) return false;
  const local = a.slice(0, a.length - (STARSEED_DOMAIN.length + 1));
  return LOCALPART_RE.test(local);
}

/**
 * Sugiere variantes de dirección @star.seed a partir del @handle y el nombre.
 * Ej: handle@star.seed, nombre.apellido@star.seed, n.apellido@star.seed,
 *     handle.seed@star.seed.
 */
export function suggestEmailVariants(handle: string, fullName: string): string[] {
  const h = sanitizeLocalPart(handle || "");
  const parts = (fullName || "")
    .trim()
    .split(/\s+/)
    .map((p) => sanitizeLocalPart(p))
    .filter(Boolean);
  const first = parts[0] || h;
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const locals = [
    h,
    last ? `${first}.${last}` : "",
    last ? `${first.charAt(0)}.${last}` : "",
    h ? `${h}.seed` : "",
    last ? `${first}${last}` : "",
  ];
  const out: string[] = [];
  for (const l of locals) {
    const loc = sanitizeLocalPart(l);
    const addr = loc ? `${loc}@${STARSEED_DOMAIN}` : "";
    if (addr && isValidStarseedAddress(addr) && !out.includes(addr)) out.push(addr);
  }
  return out.slice(0, 5);
}

/** ¿Está libre la dirección @star.seed en la red? (starseed_identities.address) */
export async function isEmailAvailable(address: string): Promise<boolean> {
  const a = (address || "").trim().toLowerCase();
  if (!isValidStarseedAddress(a)) return false;
  try {
    const sb = createClient();
    const { data } = await sb
      .from("starseed_identities")
      .select("id,address")
      .ilike("address", a)
      .limit(1);
    const rows = (data as { id: string }[]) || [];
    return rows.length === 0;
  } catch (e) {
    const tipo = clasificarErrorServicio(e);
    if (tipo === "red") {
      // Error de red: no se pudo conectar, no afirmes que el servicio está caído
      console.warn("[onboarding] no se pudo conectar al comprobar dirección (red)");
    } else {
      // Indisponibilidad: respuesta HTTP indicando fallo
      console.warn("[onboarding] indisponibilidad al comprobar dirección");
    }
    return false;
  }
}

/**
 * Reclama una dirección StarSeed para el usuario. Inserta en
 * starseed_identities (o actualiza si el usuario ya tenía una).
 */
export async function claimStarseedEmail(
  address: string,
  variants: string[] = [],
  recovery: RecoveryConfig = {},
): Promise<{ ok: boolean; error?: string }> {
  const owner = await uid();
  if (!owner) return { ok: false, error: "Necesitas iniciar sesión." };
  const a = (address || "").trim().toLowerCase();
  if (!isValidStarseedAddress(a)) {
    return { ok: false, error: "Dirección @star.seed no válida." };
  }
  try {
    const sb = createClient();

    // ¿La dirección ya pertenece a otro owner?
    const { data: taken } = await sb
      .from("starseed_identities")
      .select("id,owner,address")
      .ilike("address", a)
      .limit(1);
    const conflict = ((taken as { owner?: string }[]) || []).find(
      (r) => r.owner && r.owner !== owner,
    );
    if (conflict) return { ok: false, error: "Esa dirección ya está tomada." };

    const cleanVariants = Array.from(
      new Set([a, ...(variants || []).map((v) => v.trim().toLowerCase())]),
    ).filter((v) => isValidStarseedAddress(v));

    // ¿El usuario ya tenía una identidad? Actualiza; si no, inserta.
    const { data: mine } = await sb
      .from("starseed_identities")
      .select("id")
      .eq("owner", owner)
      .limit(1);
    const existing = ((mine as { id: string }[]) || [])[0];

    if (existing?.id) {
      const { error } = await sb
        .from("starseed_identities")
        .update({ address: a, variants: cleanVariants, recovery })
        .eq("id", existing.id)
        .eq("owner", owner);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    const { error } = await sb.from("starseed_identities").insert({
      owner,
      address: a,
      variants: cleanVariants,
      recovery,
      verified: {},
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "No se pudo reclamar la dirección." };
  }
}

/** Lee la identidad StarSeed del usuario (si existe). */
export async function getStarseedIdentity(): Promise<StarseedIdentity | null> {
  try {
    const owner = await uid();
    if (!owner) return null;
    const sb = createClient();
    const { data } = await sb
      .from("starseed_identities")
      .select("*")
      .eq("owner", owner)
      .limit(1)
      .single();
    if (!data) return null;
    const row = data as Record<string, unknown>;
    return {
      id: row.id as string,
      owner: row.owner as string,
      address: (row.address as string) || "",
      variants: (row.variants as string[]) || [],
      recovery: (row.recovery as RecoveryConfig) || {},
      verified: (row.verified as VerifiedMap) || {},
    };
  } catch {
    return null;
  }
}

// ── recuperación / verificación (flujo registrado) ───────────────────────
/**
 * Guarda la configuración de recuperación en starseed_identities.recovery.
 * Crea una identidad mínima si el usuario aún no reclamó dirección, para no
 * perder la configuración (address con placeholder en este registro local).
 */
export async function setRecovery(
  cfg: RecoveryConfig,
): Promise<{ ok: boolean; error?: string }> {
  const owner = await uid();
  if (!owner) return { ok: false, error: "Necesitas iniciar sesión." };
  try {
    const sb = createClient();
    const { data: mine } = await sb
      .from("starseed_identities")
      .select("id,recovery")
      .eq("owner", owner)
      .limit(1);
    const existing = ((mine as { id: string; recovery?: RecoveryConfig }[]) || [])[0];

    if (existing?.id) {
      const merged = { ...(existing.recovery || {}), ...cfg };
      const { error } = await sb
        .from("starseed_identities")
        .update({ recovery: merged })
        .eq("id", existing.id)
        .eq("owner", owner);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // Aún sin dirección: registramos un placeholder con la recuperación.
    const placeholder = `${owner.slice(0, 12)}@${STARSEED_DOMAIN}`;
    const { error } = await sb.from("starseed_identities").insert({
      owner,
      address: placeholder,
      variants: [],
      recovery: cfg,
      verified: {},
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "No se pudo guardar la recuperación." };
  }
}

/**
 * Solicita verificación de un canal. HONESTO: no enviamos SMS/WhatsApp reales
 * (necesitan proveedor). Registramos la intención y marcamos el canal según su
 * disponibilidad. Devuelve un código local de 6 dígitos para que el usuario lo
 * confirme en el flujo (simulación honesta — no se envía a ningún sitio externo).
 */
export interface VerificationTicket {
  ok: boolean;
  channel: RecoveryMethod | "email";
  status: ChannelStatus;
  code?: string;
  live: boolean; // true si el canal tiene entrega real (hoy: ninguno)
  note: string;
  error?: string;
}

export async function requestVerification(
  channel: RecoveryMethod | "email",
): Promise<VerificationTicket> {
  const owner = await uid();
  if (!owner) {
    return {
      ok: false,
      channel,
      status: "pendiente",
      live: false,
      note: "Inicia sesión para verificar.",
      error: "no-auth",
    };
  }

  // Genera un código local (no se envía externamente).
  const code = String(Math.floor(100000 + Math.random() * 900000));

  // Estado registrado por canal — describimos qué es real vs pendiente.
  let status: ChannelStatus = "pendiente";
  let live = false;
  let note = "";
  switch (channel) {
    case "email":
      status = "registrado";
      note =
        "Correo externo registrado para recuperación. El envío real requiere un proveedor SMTP (pendiente).";
      break;
    case "telegram":
      status = "registrado";
      note =
        "Telegram registrado. El bot puede confirmar por DM cuando se conecte; por ahora queda registrado.";
      break;
    case "whatsapp":
      status = "pendiente";
      note = "WhatsApp pendiente de proveedor (Cloud API). Registrado como intención.";
      break;
    case "sms":
      status = "pendiente";
      note = "SMS pendiente de proveedor. Registrado como intención.";
      break;
  }

  try {
    const sb = createClient();
    const { data: mine } = await sb
      .from("starseed_identities")
      .select("id,verified")
      .eq("owner", owner)
      .limit(1);
    const existing = ((mine as { id: string; verified?: VerifiedMap }[]) || [])[0];
    if (existing?.id) {
      const verified: VerifiedMap = { ...(existing.verified || {}), [channel]: status };
      await sb
        .from("starseed_identities")
        .update({ verified })
        .eq("id", existing.id)
        .eq("owner", owner);
    }
  } catch {
    /* registro best-effort */
  }

  return { ok: true, channel, status, code, live, note };
}

/**
 * Confirma un código de verificación. Como no hay entrega externa real, esto
 * marca el canal como 'verificado' localmente cuando el usuario reingresa el
 * código emitido por requestVerification. Es un flujo honesto y registrado.
 */
export async function confirmVerification(
  channel: RecoveryMethod | "email",
  code: string,
  expected: string,
): Promise<{ ok: boolean; status: ChannelStatus; error?: string }> {
  const owner = await uid();
  if (!owner) return { ok: false, status: "pendiente", error: "no-auth" };
  if (!code || !expected || code.trim() !== expected.trim()) {
    return { ok: false, status: "pendiente", error: "Código incorrecto." };
  }
  try {
    const sb = createClient();
    const { data: mine } = await sb
      .from("starseed_identities")
      .select("id,verified")
      .eq("owner", owner)
      .limit(1);
    const existing = ((mine as { id: string; verified?: VerifiedMap }[]) || [])[0];
    const verified: VerifiedMap = { ...(existing?.verified || {}), [channel]: "verificado" };
    if (existing?.id) {
      await sb
        .from("starseed_identities")
        .update({ verified })
        .eq("id", existing.id)
        .eq("owner", owner);
    }
    return { ok: true, status: "verificado" };
  } catch (e) {
    return { ok: false, status: "pendiente", error: (e as Error)?.message };
  }
}
