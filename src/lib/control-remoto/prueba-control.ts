/**
 * PRU1126A · módulo puro de prueba de control entre neuronas (ORD1114P).
 *
 * Puro, sin `node:*`, sin importar `ejecutores`, `sesion` ni `niveles` salvo `import type { Args }`.
 * Funciones de validación y generación de informes para la orden `prueba-control`.
 *
 * Validaciones:
 *   - destino: id de la neurona (UUID) o huella hex de 64 caracteres de uno de sus aparatos (DIR1128I)
 *   - duración: tope 120 000 ms, mínimo 10 000 ms
 *   - fuente: debe ser "auto", "proyeccion" o "malla"
 *   - si hay nivel, debe ser "controlar" o inferior
 *
 * Exporta `rechazoPrueba` para la parte 2 y `finalizarPrueba` que no lanza.
 */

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
    return {
        destino: a.destino,
        duracionMs: a.duracionMs,
        fuente: a.fuente,
        nivel: a.nivel as string | undefined,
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