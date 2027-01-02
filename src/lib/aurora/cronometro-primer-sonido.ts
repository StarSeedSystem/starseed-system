/**
 * CRONÓMETRO DEL PRIMER SONIDO (banco de pruebas A/B de voz)
 * ─────────────────────────────────────────────────────────────────────────────
 * Anota UNA sola vez los ms desde que se pide la síntesis hasta que suena su
 * primer audio: la misma semántica de «primer-sonido» que `medidas-voz.ts` usa
 * en todo el OS, llevada al banco de pruebas. Antes se medía el fin de la
 * reproducción, lo que mezclaba la duración de la frase en la comparación de
 * motores.
 *
 * Puro: el reloj se inyecta (`performance.now` en el navegador, un reloj de
 * mentira en las pruebas). Sin red, sin disco, sin estados globales.
 */

export interface CronometroPrimerSonido {
    /**
     * Anota la latencia del primer sonido si es la PRIMERA llamada y devuelve
     * su valor en ms; si ya se había anotado, devuelve `null` sin tocar nada.
     */
    anotar: () => number | null;
    /** La latencia ya anotada, o `null` si el audio aún no ha sonado. */
    valor: () => number | null;
}

/**
 * Crea el cronómetro: `inicio` es el instante (ms) en que se pidió la
 * síntesis y `ahora` el reloj con el que medir. Cada cronómetro es
 * independiente y anota una única vez.
 */
export function cronometroPrimerSonido(inicio: number, ahora: () => number): CronometroPrimerSonido {
    let primera: number | null = null;
    return {
        anotar: () => {
            if (primera !== null) return null;
            primera = Math.max(0, Math.round(ahora() - inicio));
            return primera;
        },
        valor: () => primera,
    };
}
