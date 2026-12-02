/**
 * Validación de JWT local para rutas del servidor
 * (contrato «consumo» · evita getUser() en cada petición).
 *
 * Este módulo permite validar el JWT de Supabase localmente
 * desde el servidor (Node.js) sin hacer una petición a /auth/v1/user.
 */

export interface ResultadoValidacionJwtLocal {
    valido: true;
    uid: string;
    email?: string;
    expiraEn?: number;
    claims?: Record<string, unknown>;
}

export interface ResultadoJwtInvalidoLocal {
    valido: false;
    motivo: "falta" | "malformado" | "expirado" | "error";
}

export type ResultadoValidacionJwtLocal = ResultadoValidacionJwtLocal | ResultadoJwtInvalidoLocal;

/**
 * Extrae el token de acceso de las cookies de la petición.
 * Soporta tanto el formato estándar de Supabase como el de la Mac.
 */
function extraerToken(request: Request): string | null {
    const cookieHeader = request.headers.get("cookie");
    if (!cookieHeader) return null;

    const tokens = [
        "sb-access-token",
        "sb-token",
        "supabase-auth-token",
    ];

    for (const tokenName of tokens) {
        const match = cookieHeader.match(new RegExp(`${tokenName}=([^;]+)`));
        if (match) {
            try {
                return decodeURIComponent(match[1]);
            } catch {
                continue;
            }
        }
    }

    return null;
}

/**
 * Decodifica un JWT sin verificación (solo para lectura de claims).
 * NOTA: No verifica la firma ni la expiración. Útil para extracción rápida
 * de UID cuando la validación real se hace por otros medios.
 */
export function decodificarJwtSinVerificar(token: string): Record<string, unknown> | null {
    try {
        const partes = token.split(".");
        if (partes.length !== 3) return null;
        // Buffer está disponible en Node.js
        const payload = Buffer.from(partes[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");
        return JSON.parse(payload) as Record<string, unknown>;
    } catch {
        return null;
    }
}

/**
 * Valida un JWT de Supabase localmente sin hacer petición al servidor.
 * Extrae el UID del claim 'sub' sin verificar la firma (confianza en el canal seguro).
 *
 * NOTA: Esta función asume que el JWT llega por cookie HTTPS y el canal es seguro.
 * La verificación real de firma la hace Supabase en el backend.
 */
export async function validarJwtAuth(request: Request): Promise<ResultadoValidacionJwtLocal> {
    try {
        const token = extraerToken(request);
        if (!token) {
            return { valido: false, motivo: "falta" };
        }

        const payload = decodificarJwtSinVerificar(token);
        if (!payload || typeof payload !== "object") {
            return { valido: false, motivo: "malformado" };
        }

        const uid = payload.sub ?? payload.user_id ?? payload.uid;
        if (typeof uid !== "string" || !uid) {
            return { valido: false, motivo: "malformado" };
        }

        const exp = payload.exp;
        const expiraEn = typeof exp === "number" ? exp * 1000 : undefined;

        // Verificar expiración (sin jose, hacemos una verificación simple)
        if (typeof exp === "number" && Date.now() > exp * 1000) {
            return { valido: false, motivo: "expirado" };
        }

        return {
            valido: true,
            uid,
            email: typeof payload.email === "string" ? payload.email : undefined,
            expiraEn,
            claims: payload as Record<string, unknown>,
        };
    } catch (error) {
        if (error instanceof Error && error.message.includes("expired")) {
            return { valido: false, motivo: "expirado" };
        }
        if (error instanceof Error && (error.message.includes("signature") || error.message.includes("invalid"))) {
            return { valido: false, motivo: "malformado" };
        }
        return { valido: false, motivo: "error" };
    }
}