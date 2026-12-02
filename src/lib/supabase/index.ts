/**
 * Utilidades de Supabase para ahorro de consumo (contrato «consumo»).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Funciones puras para validar sesiones, manejar errores 4xx sin loops de retry,
 * y optimizar el uso del API de Supabase.
 *
 * Fuente de verdad: metagenesis.md · sección 8
 */

/**
 * Comprueba si un error HTTP es 4xx (cliente) que NO debe causar retry en bucle.
 * Los errores 4xx (400, 401, 403, 404, etc.) indican problemas con la petición
 * que no se resolverán con reintentos; deben aplicar espera creciente.
 *
 * @param error - El error de Supabase o Response
 * @returns true si es un error 4xx que no debe reintentarse inmediatamente
 */
export function esErrorClientesHttp(error: { code?: string; status?: number; message?: string } | null | undefined): boolean {
    if (!error) return false;
    const status = typeof error.status === "number" ? error.status : 400;
    if (status >= 400 && status < 500) return true;
    if (error.code === "PGRST205") return true;
    const msg = String(error.message ?? "").toLowerCase();
    return msg.includes("permission denied") || msg.includes("violates constraint") || msg.includes("invalid input");
}

/**
 * Resultado de validar un JWT localmente.
 */
export interface ResultadoJwt {
    /** El JWT es válido y el uid está disponible */
    valido: true;
    uid: string;
    /** Tiempo de expiración del token en epoch ms */
    expiraEn?: number;
    /** Claims del token (solo lectura) */
    claims?: Record<string, unknown>;
}

/**
 * Resultado inválido de validar un JWT.
 */
export interface ResultadoJwtInvalido {
    valido: false;
    /** Motivo de la invalidación */
    motivo: "falta" | "malformado" | "expirado" | "error";
}

/**
 * Tipo unión para el resultado de validación JWT.
 */
export type ResultadoValidacionJwt = ResultadoJwt | ResultadoJwtInvalido;

/**
 * Decodifica un JWT sin verificación (solo para lectura de claims).
 * NOTA: Esto NO verifica la firma; es solo para extraer el uid del token
 * existente en cookies/sesión. La verificación real la hace el servidor.
 *
 * @param jwt - El token JWT a decodificar
 * @returns El payload decodificado o null si está malformado
 */
export function decodificarJwt(jwt: string | null | undefined): Record<string, unknown> | null {
    if (!jwt || typeof jwt !== "string") return null;
    try {
        const partes = jwt.split(".");
        if (partes.length !== 3) return null;
        const payload = partes[1];
        const decodificado = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
        return JSON.parse(decodificado) as Record<string, unknown>;
    } catch {
        return null;
    }
}

/**
 * Extrae el uid de un JWT sin hacer petición al servidor.
 * Usa el token de la cookie de sesión de Supabase.
 *
 * @returns El uid del usuario o null si no hay sesión válida
 */
export function uidDesdeJwt(): string | null {
    if (typeof window === "undefined") return null;
    try {
        const cookies = document.cookie;
        const match = cookies.match(/sb-(?:access_token|token)=([^;]+)/);
        if (!match) return null;
        const jwt = match[1];
        const payload = decodificarJwt(decodeURIComponent(jwt));
        if (!payload || typeof payload !== "object") return null;
        const uid = payload.sub ?? payload.user_id ?? payload.uid;
        return typeof uid === "string" && uid ? uid : null;
    } catch {
        return null;
    }
}

/**
 * Verifica si un JWT está dentro de su ventana de validez.
 *
 * @param jwt - El token JWT a verificar
 * @param margenMs - Margen de seguridad en milisegundos (default: 30000 = 30s)
 * @returns true si el JWT es válido y no está cerca de expirar
 */
export function jwtVigente(jwt: string | null | undefined, margenMs = 30_000): boolean {
    const payload = decodificarJwt(jwt);
    if (!payload || typeof payload !== "object") return false;
    const exp = payload.exp;
    if (typeof exp !== "number" || !Number.isFinite(exp)) return false;
    return exp * 1000 > Date.now() + margenMs;
}

/**
 * Crea un error de Supabase con código 400 específico para señales.
 * Se usa para testing y para normalizar errores del API.
 */
export interface ErrorSupabase {
    code: string;
    message: string;
    status?: number;
    details?: string;
}

/**
 * Normaliza un error de Supabase a un formato estandarizado.
 */
export function normalizarErrorSupabase(error: unknown): ErrorSupabase | null {
    if (!error || typeof error !== "object") return null;
    const e = error as Record<string, unknown>;
    const code = typeof e.code === "string" ? e.code : "";
    const message = typeof e.message === "string" ? e.message : "";
    return { code, message, status: typeof e.status === "number" ? e.status : undefined, details: typeof e.details === "string" ? e.details : undefined };
}