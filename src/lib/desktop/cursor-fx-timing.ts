/**
 * StarSeed OS — Click FX Timing Constants
 * ---------------------------------------
 * Única fuente de verdad de los tiempos de las animaciones de clic.
 * La usan el CSS (interpolado) y la limpieza de React.
 * Módulo puro: sin React, sin DOM.
 *
 * CLK1221C: el nodo se borraba antes de que terminara la última capa
 * (el anillo 3 de «liquid-ripple» empieza a los 170 ms y dura 720 ms → 890 ms,
 * pero se limpiaba a los 830 ms), y la capa quedaba en z-index 200, debajo de
 * ventanas y diálogos. Ahora el tiempo de vida sale de las capas reales y la capa
 * va encima de todo (no recibe eventos: pointer-events none).
 */

export type ClickFxKind = "parpadeo" | "liquid-ripple" | "star-burst" | "neon-bubble";

/** Duración de la animación principal de cada efecto (ms). */
export const CLICK_FX_DURATION_MS: Record<ClickFxKind, number> = {
    /** El ojo pequeño que parpadea en el punto (cuando no hay cursor StarSeed vivo). */
    parpadeo: 560,
    "liquid-ripple": 720,
    "star-burst": 680,
    "neon-bubble": 820,
} as const;

/** Retrasos de los tres anillos de «liquid-ripple» (ms). */
export const RIPPLE_RING_DELAYS_MS = [0, 90, 170] as const;
/** Chispas de «star-burst»: duración y escalonado (ms). */
export const SPARK_DURATION_MS = 550;
export const SPARK_STAGGER_MS = 20;
export const SPARK_COUNT = 4;

export interface ClickFxLayer {
    delayMs: number;
    durationMs: number;
}

/** Todas las capas que pinta cada efecto, con su retraso y su duración reales. */
export const CLICK_FX_LAYERS: Record<ClickFxKind, ReadonlyArray<ClickFxLayer>> = {
    "liquid-ripple": RIPPLE_RING_DELAYS_MS.map((delayMs) => ({ delayMs, durationMs: CLICK_FX_DURATION_MS["liquid-ripple"] })),
    "star-burst": [
        { delayMs: 0, durationMs: CLICK_FX_DURATION_MS["star-burst"] },
        ...Array.from({ length: SPARK_COUNT }, (_, i) => ({ delayMs: i * SPARK_STAGGER_MS, durationMs: SPARK_DURATION_MS })),
    ],
    "neon-bubble": [{ delayMs: 0, durationMs: CLICK_FX_DURATION_MS["neon-bubble"] }],
    parpadeo: [{ delayMs: 0, durationMs: CLICK_FX_DURATION_MS.parpadeo }],
};

/** Instante (ms desde el clic) en que termina la última capa del efecto. */
export function clickFxEndMs(kind: ClickFxKind): number {
    return Math.max(...CLICK_FX_LAYERS[kind].map((l) => l.delayMs + l.durationMs));
}

/** Tiempo de vida del nodo: hasta que acaba su última capa. */
export const CLICK_FX_TTL_MS: Record<ClickFxKind, number> = {
    parpadeo: clickFxEndMs("parpadeo"),
    "liquid-ripple": clickFxEndMs("liquid-ripple"),
    "star-burst": clickFxEndMs("star-burst"),
    "neon-bubble": clickFxEndMs("neon-bubble"),
};

/** Margen para el último pintado (fotogramas lentos en equipos cargados). */
export const CLEANUP_BUFFER_MS = 120;

export function cleanupTimeoutMs(kind: ClickFxKind): number {
    return CLICK_FX_TTL_MS[kind] + CLEANUP_BUFFER_MS;
}

/** Duración CSS (p. ej. "0.72s") para interpolar en las plantillas. */
export function cssDuration(kind: ClickFxKind): string {
    return `${(CLICK_FX_DURATION_MS[kind] / 1000).toFixed(2)}s`;
}

/** Encima de cualquier ventana, diálogo u overlay del OS. */
export const CLICK_FX_Z_INDEX = 2147483647;

/** Estilo de la capa: sin recortes y sin capturar eventos. */
export const CONTAINER_STYLE = {
    position: "fixed" as const,
    inset: 0,
    zIndex: CLICK_FX_Z_INDEX,
    pointerEvents: "none" as const,
    overflow: "visible" as const,
} as const;

/** Comprueba que ningún nodo se borra antes de terminar su última capa. */
export function verifyTimingConsistency(): void {
    for (const kind of Object.keys(CLICK_FX_LAYERS) as ClickFxKind[]) {
        if (cleanupTimeoutMs(kind) < clickFxEndMs(kind)) {
            throw new Error(`cleanup (${cleanupTimeoutMs(kind)}ms) < fin de la última capa (${clickFxEndMs(kind)}ms) para ${kind}`);
        }
    }
}
