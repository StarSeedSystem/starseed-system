/**
 * Ahorro en la sesión del navegador para supabase.auth.getUser()
 * (contrato «consumo» · CON1010, 2026-10-10).
 *
 * Este módulo exporta la función `ahorrarAuth` que envuelve el cliente de auth
 * de Supabase para evitar peticiones repetidas a /auth/v1/user.
 *
 * Usado en: src/utils/supabase/client.ts
 */

export const GETUSER_VIGENCIA_MS = 60_000;

export interface AuthAhorrable {
    getUser: (jwt?: string) => Promise<{ data: { user: { id?: string } | null } | null; error: unknown }>;
    onAuthStateChange: (
        cb: (evento: string, sesion: { user?: { id?: string } | null } | null) => void | Promise<void>,
    ) => unknown;
}

export interface EstadisticaAhorroAuth {
    pedidas: number;
    aLaRed: number;
    ecosSilenciados: number;
}

const MARCA = Symbol.for("starseed.consumo.auth-ahorro");

const INVALIDAN = new Set(["SIGNED_OUT", "USER_UPDATED", "SIGNED_IN", "PASSWORD_RECOVERY", "MFA_CHALLENGE_VERIFIED"]);

function uidDe(sesion: { user?: { id?: string } | null } | null | undefined): string | null {
    const id = sesion?.user?.id;
    return typeof id === "string" && id ? id : null;
}

export function ahorrarAuth(
    auth: AuthAhorrable | null | undefined,
    op: { ahora?: () => number; vigenciaMs?: number } = {},
): EstadisticaAhorroAuth | null {
    if (!auth || typeof auth !== "object") return null;
    const marcado = (auth as unknown as Record<symbol, EstadisticaAhorroAuth | undefined>)[MARCA];
    if (marcado) return marcado;
    if (typeof auth.getUser !== "function" || typeof auth.onAuthStateChange !== "function") return null;

    const ahora = op.ahora ?? (() => Date.now());
    const vigencia = op.vigenciaMs ?? GETUSER_VIGENCIA_MS;
    const stats: EstadisticaAhorroAuth = { pedidas: 0, aLaRed: 0, ecosSilenciados: 0 };
    const getUserOriginal = auth.getUser.bind(auth);
    const onAuthOriginal = auth.onAuthStateChange.bind(auth);

    type Resp = Awaited<ReturnType<AuthAhorrable["getUser"]>>;
    let generacion = 0;
    let guardada: { en: number; gen: number; resp: Resp } | null = null;
    let enVuelo: { gen: number; promesa: Promise<Resp> } | null = null;

    const invalidar = () => {
        generacion++;
        guardada = null;
        enVuelo = null;
    };

    const copia = (resp: Resp): Resp => {
        try {
            return !resp?.error && typeof structuredClone === "function" ? structuredClone(resp) : resp;
        } catch {
            return resp;
        }
    };

    function getUserCompartido(jwt?: string): Promise<Resp> {
        if (typeof jwt === "string" && jwt) return getUserOriginal(jwt);
        stats.pedidas++;
        const t = ahora();
        if (guardada && guardada.gen === generacion && t - guardada.en < vigencia) {
            return Promise.resolve(copia(guardada.resp));
        }
        if (enVuelo && enVuelo.gen === generacion) return enVuelo.promesa.then(copia);
        const gen = generacion;
        stats.aLaRed++;
        const promesa = getUserOriginal().then(
            (resp) => {
                if (gen === generacion && resp && !resp.error && resp.data?.user) {
                    guardada = { en: ahora(), gen, resp };
                }
                if (enVuelo?.promesa === promesa) enVuelo = null;
                return resp;
            },
            (e: unknown) => {
                if (enVuelo?.promesa === promesa) enVuelo = null;
                throw e;
            },
        );
        enVuelo = { gen, promesa };
        return promesa.then(copia);
    }

    function onAuthFiltrado(
        cb: (evento: string, sesion: { user?: { id?: string } | null } | null) => void | Promise<void>,
    ): unknown {
        let conocida: string | null | undefined;
        return onAuthOriginal((evento, sesion) => {
            const uid = uidDe(sesion);
            if (evento === "SIGNED_IN" && conocida !== undefined && conocida === uid) {
                stats.ecosSilenciados++;
                return;
            }
            conocida = evento === "SIGNED_OUT" ? null : uid;
            return cb(evento, sesion);
        });
    }

    try {
        let ultimaCuenta: string | null | undefined;
        onAuthOriginal((evento, sesion) => {
            const uid = uidDe(sesion);
            if (evento === "SIGNED_IN" && ultimaCuenta !== undefined && ultimaCuenta === uid) return;
            if (INVALIDAN.has(evento) || uid !== (ultimaCuenta ?? null)) invalidar();
            ultimaCuenta = evento === "SIGNED_OUT" ? null : uid;
        });
        auth.getUser = getUserCompartido as AuthAhorrable["getUser"];
        auth.onAuthStateChange = onAuthFiltrado as AuthAhorrable["onAuthStateChange"];
        Object.defineProperty(auth, MARCA, { value: stats, enumerable: false });
        return stats;
    } catch {
        return null;
    }
}