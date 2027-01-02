/**
 * PSP0102E · Un canal de Supabase Realtime que el SERVIDOR cierra no vuelve solo: realtime-js lo quita del socket y
 * para su reintento. Si se sigue usando (`subscribe()` otra vez sobre el mismo objeto), manda pero ya no oye nada.
 * Esto decide cuándo crear uno nuevo. Los fallos de red (CHANNEL_ERROR, TIMED_OUT) los reintenta la librería. Puro.
 */

const ESPERAS_MS = [2_000, 5_000, 15_000, 60_000, 300_000];
/** Un canal que duró esto estaba sano: el siguiente cierre empieza otra vez por la espera corta. */
const SANO_MS = 120_000;

export interface VueltaCanal {
    /** El canal se unió. */
    unido(): void;
    /** El servidor lo cerró: programa uno nuevo (uno a la vez) y devuelve cuánto espera. */
    cerrado(rehacer: () => void): number;
    /** Lo cerramos nosotros: nada pendiente. */
    parar(): void;
}

export function crearVueltaCanal(ahora: () => number = Date.now): VueltaCanal {
    let n = 0;
    let desde: number | null = null;
    let t: ReturnType<typeof setTimeout> | null = null;
    const quitar = () => {
        if (t) clearTimeout(t);
        t = null;
    };
    return {
        unido() {
            desde = ahora();
        },
        cerrado(rehacer) {
            if (desde !== null && ahora() - desde >= SANO_MS) n = 0;
            desde = null;
            const ms = ESPERAS_MS[Math.min(n, ESPERAS_MS.length - 1)];
            n += 1;
            quitar();
            t = setTimeout(() => {
                t = null;
                rehacer();
            }, ms);
            return ms;
        },
        parar() {
            quitar();
            n = 0;
            desde = null;
        },
    };
}
