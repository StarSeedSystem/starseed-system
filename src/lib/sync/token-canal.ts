/**
 * PSP0102G · El token del tiempo real, al día también con la app oculta.
 *
 * Con la app oculta, auth-js para su renovación. Y en cuanto hay un `SIGNED_IN` o `TOKEN_REFRESHED`, supabase-js llama a
 * `realtime.setAuth(token)`, que deja ese token FIJO: el latido ya no lo renueva. Al caducar (1 h) el servidor cierra los
 * canales, y crear otro con el mismo token caducado vuelve a cerrarse. `setAuth()` sin argumentos pide el de la sesión
 * (la renueva si caducó) y devuelve el latido a ese modo.
 */

interface ConTiempoReal {
    auth?: { onAuthStateChange?: (cb: (evento: string) => void) => unknown };
    realtime?: { setAuth?: (token?: string | null) => Promise<unknown>; accessTokenValue?: string | null };
}

const TOPE_MS = 8_000;

/** Pone en el socket el token vigente de la sesión. Nunca rechaza; como mucho espera 8 s. */
export async function ponerTokenVigente(cliente: unknown): Promise<void> {
    const rt = (cliente as ConTiempoReal | null)?.realtime;
    if (typeof rt?.setAuth !== "function") return;
    let t: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([
            rt.setAuth(),
            new Promise<void>((ok) => { t = setTimeout(ok, TOPE_MS); }),
        ]);
    } catch {
        /* sin red: el siguiente intento */
    } finally {
        clearTimeout(t);
    }
}

/** Tras cada token fijado por supabase-js, vuelve al modo en que el latido lo renueva. */
export function mantenerTokenVivo(cliente: unknown): void {
    try {
        (cliente as ConTiempoReal).auth?.onAuthStateChange?.((evento) => {
            if (evento !== "TOKEN_REFRESHED" && evento !== "SIGNED_IN") return;
            // Fuera del aviso: auth-js lo da con su cerrojo echado y `setAuth()` lee la sesión.
            setTimeout(() => void ponerTokenVigente(cliente), 0);
        });
    } catch {
        /* el cliente queda como estaba */
    }
}

/** Para el registro, sin el token: «caducado-hace=90s», «vale=1200s» o «sin-token». */
export function estadoDelToken(cliente: unknown, ahoraMs: number = Date.now()): string {
    try {
        const cuerpo = (cliente as ConTiempoReal).realtime?.accessTokenValue?.split(".")[1];
        if (!cuerpo) return "sin-token";
        const { exp } = JSON.parse(atob(cuerpo.replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
        if (typeof exp !== "number") return "sin-token";
        const s = Math.round(exp - ahoraMs / 1000);
        return s > 0 ? `vale=${s}s` : `caducado-hace=${-s}s`;
    } catch {
        return "sin-token";
    }
}
