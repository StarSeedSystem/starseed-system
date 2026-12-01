/**
 * PRU1126A · módulo puro de prueba de control entre neuronas (ORD1114P).
 *
 * Puro, sin `node:*`, sin red ni disco. Solo importa la lista cerrada de vías de BAN1130M y el tipo
 * `Lana` de la matriz de enlaces; nada de `ejecutores`, `sesion` ni `niveles`.
 * Funciones de validación y generación de informes para la orden `prueba-control`.
 *
 * Validaciones:
 *   - destino: id de la neurona (UUID) o huella hex de 64 caracteres de uno de sus aparatos (DIR1128I)
 *   - duración: tope 120 000 ms, mínimo 10 000 ms
 *   - fuente: debe ser "auto", "proyeccion" o "malla"
 *   - si hay nivel, debe ser "controlar" o inferior
 *   - via (CTL1201V): opcional, la misma lista cerrada que las órdenes de BAN1130M
 *
 * Exporta `rechazoPrueba` para la parte 2 y `finalizarPrueba` que no lanza.
 *
 * CTL1201V · carril forzado: con una `via` concreta, el vídeo, la entrada y las órdenes van SOLO
 * por ese carril; si la pareja no lo tiene (matriz-enlaces.ts) la prueba termina en
 * `carril-no-disponible` sin probar otro. La línea `prueba-fin` dice el carril REAL de cada flujo.
 */

import { VIAS, esViaMalla, type ViaMalla } from "../banco-llamadas/ordenes-malla";
import type { Lana } from "../malla/matriz-enlaces";

/** Las mismas vías que las órdenes de BAN1130M: una sola lista cerrada en todo el código. */
export const VIAS_PRUEBA: readonly ViaMalla[] = VIAS;
export type ViaPrueba = ViaMalla;

const RE_HUELLA = /^[0-9a-f]{64}$/;
const RE_UUID_NEURONA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * (DIR1128I) El destino de una prueba es el id de la neurona (UUID en minúsculas) o la huella de 64 hex de uno de
 * sus aparatos. Antes solo se aceptaba la huella y el ejecutor se la pasaba tal cual a la pantalla, que espera un id
 * de neurona: ninguna prueba podía abrir sesión.
 */
export function esDestinoDePrueba(x: unknown): x is string {
    return typeof x === "string" && (RE_HUELLA.test(x) || RE_UUID_NEURONA.test(x));
}

/** Resuelve el destino al id de una neurona: un UUID pasa tal cual; una huella se busca entre los aparatos de la cuenta. Pura. */
export function neuronaDeDestino(destino: string, neuronas: readonly { id: string; capabilities?: unknown }[]): string | null {
    if (RE_UUID_NEURONA.test(destino)) return destino;
    if (!RE_HUELLA.test(destino)) return null;
    for (const n of neuronas) {
        const caps = (n.capabilities ?? {}) as { aparato?: { huella?: unknown }; aparatos?: Record<string, { huella?: unknown } | null> };
        if (caps.aparato?.huella === destino) return n.id;
        for (const a of Object.values(caps.aparatos ?? {})) if (a && a.huella === destino) return n.id;
    }
    return null;
}
const MAX_DURACION_MS = 120_000;
const MIN_DURACION_MS = 10_000;
const FUENTES_VALIDAS = ["auto", "proyeccion", "malla"] as const;
const NIVELES_VALIDOS_FASE1 = ["ver", "controlar"];

export interface ArgsPruebaControl {
    /** Huella SHA-256 hex (64 chars) de la neurona destino. */
    destino: string;
    /** Duración en ms (mín 10s, tope 120s). */
    duracionMs: number;
    /** Fuente: "auto", "proyeccion" o "malla". */
    fuente: string;
    /** Nivel concedido: "ver" o "controlar" (fase 1). */
    nivel?: string;
    /** (CTL1201V) Carril forzado, con la lista cerrada de BAN1130M. Ausente = "auto". */
    via?: string;
}

export interface InformePruebaControl {
    /** `ok` siempre presente. */
    ok: boolean;
    /** Causa o motivo del resultado. */
    motivo: string;
    /** Duración medida en ms (puede ser 0 si no hubo cuadros). */
    duracionMs: number;
    /** Cuadros efectivamente mostrados. */
    cuadros: number;
    /** Latencia media en ms entre cuadros (0 si no hubo cuadros). */
    latenciaMs: number;
    /** Retardo aplicado en ms entre cuadros (0 si no hubo retardo). */
    retardoMs: number;
}

/** Valida los argumentos de una orden `prueba-control`.
 * Devuelve `ArgsPruebaControl` validado o `null` si son inválidos. */
export function validarArgsPruebaControl(a: ArgsPruebaControl): ArgsPruebaControl | null {
    if (!esDestinoDePrueba(a.destino)) return null;
    if (typeof a.duracionMs !== "number" || !Number.isInteger(a.duracionMs)) return null;
    if (a.duracionMs < MIN_DURACION_MS || a.duracionMs > MAX_DURACION_MS) return null;
    if (typeof a.fuente !== "string") return null;
    if (!FUENTES_VALIDAS.includes(a.fuente as any)) return null;
    if (typeof a.nivel !== "undefined") {
        if (!NIVELES_VALIDOS_FASE1.includes(a.nivel as any)) return null;
    }
    if (typeof a.via !== "undefined" && !esViaMalla(a.via)) return null;
    return {
        destino: a.destino,
        duracionMs: a.duracionMs,
        fuente: a.fuente,
        nivel: a.nivel as string | undefined,
        ...(typeof a.via === "string" ? { via: a.via } : {}),
    };
}

/** Genera un rechazo de prueba con motivo.
 * Devuelve un informe `InformePruebaControl` con `ok=false`. */
export function rechazoPrueba(motivo: "sin-permiso" | "no-aceptado" | "duracion"): InformePruebaControl {
    return { ok: false, motivo, duracionMs: 0, cuadros: 0, latenciaMs: 0, retardoMs: 0 };
}

/** Finaliza una prueba de control y devuelve un `InformePruebaControl`.
 * Con 0 cuadros, devuelve `ok=false` con motivo "sin-cuadros".
 * Nunca lanza errores. */
export function finalizarPrueba(
    estado: {
        /** Cuadros mostrados. */
        cuadros: number;
        /** Latencia media medida en ms. */
        latenciaMs: number;
        /** Retardo aplicado entre cuadros en ms. */
        retardoMs: number;
    },
): InformePruebaControl {
    if (estado.cuadros === 0) {
        return { ok: false, motivo: "sin-cuadros", duracionMs: 0, cuadros: 0, latenciaMs: 0, retardoMs: 0 };
    }
    const duracionMs = estado.cuadros * (estado.latenciaMs + estado.retardoMs);
    return {
        ok: true,
        motivo: "ok",
        duracionMs,
        cuadros: estado.cuadros,
        latenciaMs: estado.latenciaMs,
        retardoMs: estado.retardoMs,
    };
}
/* ══════════════════════════ CTL1201V · carril forzado ══════════════════════════ */

const CARRIL_DE_VIA: Readonly<Record<string, Lana>> = {
    "lan-tcp": "lan-tcp",
    "ble-gatt": "ble-gatt",
    "ble-l2cap": "ble-l2cap",
    "wifi-direct": "wifi-direct",
    "wifi-aware": "wifi-aware",
};

/** Carril directo de matriz-enlaces que pide una vía; null para auto/cuenta/rele (no son carriles de la matriz). Pura. */
export function carrilDeVia(via: ViaMalla | undefined): Lana | null {
    return via ? (CARRIL_DE_VIA[via] ?? null) : null;
}

/** ¿La pareja tiene el carril pedido? auto/cuenta/rele no los juzga la matriz. Pura. */
export function carrilDisponibleEnPareja(via: ViaMalla | undefined, decision: { lanas: readonly { lana: Lana }[] }): boolean {
    const carril = carrilDeVia(via);
    if (!carril) return true;
    return decision.lanas.some((d) => d.lana === carril);
}

/** Costura de disponibilidad a partir de la decisión de matriz-enlaces (para el ejecutor inyectado). Pura. */
export function disponibilidadDesdePareja(decision: { lanas: readonly { lana: Lana }[] }): (via: ViaMalla) => boolean {
    return (via) => carrilDisponibleEnPareja(via, decision);
}

/** Solo se cree una vía de la lista cerrada; lo raro se dice «auto», nunca se inventa. Pura. */
export function viaReportada(x: unknown): ViaMalla {
    return esViaMalla(x) ? x : "auto";
}

/** La costura: cada flujo dice por qué vía viajó de verdad (lista cerrada; lo raro se sanea a «auto»). */
export interface MundoPruebaCarril {
    carrilDisponible(via: ViaMalla): boolean;
    video(via: ViaMalla): Promise<{ ok: boolean; via: string; cuadros: number; latenciaMs: number; motivo?: string }>;
    entrada(via: ViaMalla): Promise<{ ok: boolean; via: string; motivo?: string }>;
    ordenes(via: ViaMalla): Promise<{ ok: boolean; via: string; motivo?: string }>;
}

export interface ResultadoPruebaCarril {
    ok: boolean;
    motivo: string;
    /** Carril PEDIDO (auto si no se forzó ninguno). */
    viaPedida: ViaMalla;
    /** Carriles REALES por los que viajó cada flujo; null si la prueba no llegó a abrirlos. */
    viaVideo: ViaMalla | null;
    viaEntrada: ViaMalla | null;
    viaOrdenes: ViaMalla | null;
    cuadros: number;
    latenciaMs: number;
    duracionMs: number;
    fps: number;
}

/**
 * Ejecuta la prueba con el transporte inyectado. Si se fuerza un carril directo y la pareja no lo
 * tiene, termina en `carril-no-disponible` SIN abrir ningún flujo (no se prueba otro carril).
 */
export async function ejecutarPruebaCarril(
    args: { via?: ViaMalla; duracionMs: number },
    mundo: MundoPruebaCarril,
): Promise<ResultadoPruebaCarril> {
    const viaPedida = args.via ?? "auto";
    const vacio: ResultadoPruebaCarril = { ok: false, motivo: "", viaPedida, viaVideo: null, viaEntrada: null, viaOrdenes: null, cuadros: 0, latenciaMs: 0, duracionMs: 0, fps: 0 };
    if (viaPedida !== "auto" && !mundo.carrilDisponible(viaPedida)) return { ...vacio, motivo: "carril-no-disponible" };

    const v = await mundo.video(viaPedida);
    const e = await mundo.entrada(viaPedida);
    const o = await mundo.ordenes(viaPedida);
    const viaVideo = viaReportada(v.via);
    const viaEntrada = viaReportada(e.via);
    const viaOrdenes = viaReportada(o.via);
    const duracionMs = Math.max(0, Math.round(args.duracionMs));
    const fps = duracionMs > 0 ? Math.round((v.cuadros / (duracionMs / 1000)) * 10) / 10 : 0;
    // Solo los carriles de la matriz se pueden exigir: auto/cuenta/rele no son carriles directos.
    const forzadoDirecto = carrilDeVia(viaPedida) !== null;
    const reales = [viaVideo, viaEntrada, viaOrdenes];
    const motivo = forzadoDirecto && reales.some((x) => x !== viaPedida)
        ? "carril-no-respetado"
        : v.ok && e.ok && o.ok
            ? "ok"
            : v.motivo ?? e.motivo ?? o.motivo ?? "fallo";
    return { ok: motivo === "ok", motivo, viaPedida, viaVideo, viaEntrada, viaOrdenes, cuadros: v.cuadros, latenciaMs: v.latenciaMs, duracionMs, fps };
}

/** Línea `prueba-fin` con el carril REAL de cada flujo y los cuadros por segundo. Pura. */
export function lineaFinPruebaCarril(id: string, destino: string, durS: number, r: ResultadoPruebaCarril): string {
    const estado = r.ok ? "ok" : "fallo";
    const d8 = destino.slice(0, 8);
    const dur = Math.max(0, Math.round(durS));
    const v = r.viaVideo ?? "sin-determinar";
    const e = r.viaEntrada ?? "sin-determinar";
    const o = r.viaOrdenes ?? "sin-determinar";
    return `prueba-fin id=${id} resultado=${estado} motivo=${r.motivo} destino=${d8} dur=${dur} via-pedida=${r.viaPedida} via-video=${v} via-entrada=${e} via-ordenes=${o} fps=${r.fps} cuadros=${r.cuadros} latencia=${r.latenciaMs}`;
}
