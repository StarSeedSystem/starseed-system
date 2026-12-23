/**
 * EST1222A · la prueba de ESTACIÓN en vivo del banco (orden `prueba-estacion`) en la app de la Mac.
 *
 * La Mac crea una estación PRIVADA (cifrada con su token; las públicas escribirían en el directorio de verdad), la
 * sintoniza como anfitriona, pide a cada neurona por el control entre neuronas que la sintonice
 * («sintonizar-estacion»), espera a que cada una oiga al anfitrión, la mantiene la duración pedida leyendo por qué
 * canales llega a cada una («leer-estacion») y al final las saca a todas. Verde solo si todas oyeron al anfitrión.
 * El enlace lleva la clave de la estación: nunca se anota. Pura salvo lo inyectado.
 */

export interface FotoEstacionNeurona {
    sintonizada: boolean;
    anfitrionVisto?: boolean;
    canales?: { tipo: string; abierto: boolean }[];
    oyentes?: number | null;
    descartados?: number;
}

export interface IoEstacionBanco {
    /** Crea la estación privada y la sintoniza aquí como anfitriona. `enlace`: el de escuchar (con token, sin llave de control). */
    crear(): Promise<{ ok: boolean; enlace?: string; motivo?: string }>;
    /** Orden de control a una neurona. */
    orden(neurona: string, nombre: "sintonizar-estacion" | "leer-estacion" | "salir-estacion", args: Record<string, unknown>): Promise<{ ok: boolean; motivo?: string; resultado?: unknown }>;
    /** Oyentes que ve el anfitrión y sus canales abiertos. */
    miFoto(): Promise<{ oyentes: number | null; canales: { tipo: string; abierto: boolean }[] } | null>;
    salir(): Promise<void>;
    ahora(): number;
    dormir(ms: number): Promise<void>;
    anotar?(detalle: string): void;
}

export interface ResultadoEstacionBanco {
    ok: boolean;
    motivo?: string;
    /** Neuronas que sintonizaron y oyeron al anfitrión. */
    oyeron: number;
    /** Máximo de oyentes que vio el anfitrión. */
    oyentes: number | null;
    /** Canales abiertos por tipo, sumando las neuronas (p. ej. «internet:2,local:0,rele:0»). */
    canales: string;
    faltan: string[];
}

export const ESPERA_ANFITRION_MS = 30_000;
export const PASO_ESTACION_MS = 2_000;
const TIPOS_CANAL = ["internet", "local", "rele"] as const;

function limpiar(m: unknown): string {
    const t = String(m ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return t.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "sin-dato";
}

export function leerFotoNeurona(x: unknown): FotoEstacionNeurona {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const canales = Array.isArray(o.canales)
        ? (o.canales as unknown[]).filter((c): c is { tipo: string; abierto: boolean } => !!c && typeof (c as { tipo?: unknown }).tipo === "string").map((c) => ({ tipo: c.tipo, abierto: c.abierto === true }))
        : [];
    return {
        sintonizada: o.sintonizada === true,
        anfitrionVisto: o.anfitrionVisto === true,
        canales,
        oyentes: typeof o.oyentes === "number" ? o.oyentes : null,
        descartados: typeof o.descartados === "number" ? o.descartados : 0,
    };
}

/** «internet:2,local:0,rele:0»: canales abiertos de cada tipo sumando las neuronas. Pura. */
export function resumenCanales(fotos: FotoEstacionNeurona[]): string {
    const n: Record<string, number> = { internet: 0, local: 0, rele: 0 };
    for (const f of fotos) for (const c of f.canales ?? []) if (c.abierto && c.tipo in n) n[c.tipo] += 1;
    return TIPOS_CANAL.map((t) => `${t}:${n[t]}`).join(",");
}

export async function estacionDeBanco(io: IoEstacionBanco, destinos: string[], duracionMs: number): Promise<ResultadoEstacionBanco> {
    const pedidas = Array.from(new Set(destinos.map((d) => d.toLowerCase())));
    const t0 = io.ahora();
    const fotos = new Map<string, FotoEstacionNeurona>();
    let maxOyentes: number | null = null;
    const vacio = (motivo: string): ResultadoEstacionBanco => ({ ok: false, motivo, oyeron: 0, oyentes: null, canales: resumenCanales([]), faltan: pedidas });
    try {
        const c = await io.crear();
        if (!c.ok || !c.enlace) return vacio(`sin-estacion:${limpiar(c.motivo)}`);
        const enlace = c.enlace;
        await Promise.all(
            pedidas.map(async (d) => {
                const r = await io.orden(d, "sintonizar-estacion", { enlace }).catch((e: unknown) => ({ ok: false, motivo: e instanceof Error ? e.message : String(e) }) as { ok: boolean; motivo?: string; resultado?: unknown });
                if (r.ok) fotos.set(d, leerFotoNeurona(r.resultado));
                else io.anotar?.(`estacion sintonizar neurona=${d.slice(0, 8)} motivo=${limpiar(r.motivo)}`);
            }),
        );
        const leerTodas = async () => {
            await Promise.all(
                Array.from(fotos.keys()).map(async (d) => {
                    const r = await io.orden(d, "leer-estacion", {}).catch(() => null);
                    if (r?.ok) fotos.set(d, leerFotoNeurona(r.resultado));
                }),
            );
            const mia = await io.miFoto().catch(() => null);
            if (mia && typeof mia.oyentes === "number") maxOyentes = Math.max(maxOyentes ?? 0, mia.oyentes);
        };
        const oyen = () => Array.from(fotos.entries()).filter(([, f]) => f.sintonizada && f.anfitrionVisto).map(([d]) => d);
        // Esperar a que cada una oiga al anfitrión (su estado firmado).
        while (oyen().length < pedidas.length && io.ahora() - t0 < ESPERA_ANFITRION_MS) {
            await io.dormir(PASO_ESTACION_MS);
            await leerTodas();
        }
        io.anotar?.(`estacion oyen=${oyen().length}/${pedidas.length} tras_s=${Math.round((io.ahora() - t0) / 1000)} canales=${resumenCanales(Array.from(fotos.values()))}`);
        while (io.ahora() - t0 < duracionMs) {
            await io.dormir(Math.min(PASO_ESTACION_MS * 5, Math.max(0, duracionMs - (io.ahora() - t0))));
            await leerTodas();
        }
        const finales = oyen();
        const faltan = pedidas.filter((d) => !finales.includes(d));
        const r: ResultadoEstacionBanco = { ok: faltan.length === 0, oyeron: finales.length, oyentes: maxOyentes, canales: resumenCanales(Array.from(fotos.values())), faltan };
        if (faltan.length) r.motivo = finales.length ? `faltan-${faltan.length}` : "nadie-oye";
        return r;
    } catch (e) {
        return { ...vacio(limpiar(e instanceof Error ? e.message : e)), canales: resumenCanales(Array.from(fotos.values())) };
    } finally {
        await Promise.all(Array.from(fotos.keys()).map((d) => io.orden(d, "salir-estacion", {}).catch(() => undefined)));
        await io.salir().catch(() => undefined);
    }
}
