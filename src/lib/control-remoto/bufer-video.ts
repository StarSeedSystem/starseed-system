/**
 * CTL1223A · cuánto espera el navegador antes de enseñar un cuadro ya recibido.
 *
 * Para ver una película conviene guardar un poco; para manejar un aparato, cada milisegundo guardado es retraso del
 * puntero. Es un mínimo que se le pide al navegador: si la red llega a saltos, él lo sube solo.
 */

/** Mínimo pedido (ms) según la ida y vuelta. Entre 15 y 20 ms, y entre 70 y 80, se queda el que había (sin vaivén). */
export function objetivoBuferMs(rttMs: number, previo: number | null): number {
    if (!Number.isFinite(rttMs) || rttMs < 0) return previo ?? 0;
    if (rttMs >= 80) return 50;
    if (rttMs >= 70 && previo === 50) return 50;
    if (rttMs >= 20) return 30;
    if (rttMs >= 15 && previo !== null && previo > 0) return 30;
    return 0;
}

/** Lo pone en el receptor por la vía estándar y, si no está, por la antigua de Chromium (segundos). false si no hay ninguna. */
export function ponerBufer(receptor: unknown, ms: number): boolean {
    if (!receptor || typeof receptor !== "object") return false;
    const r = receptor as { jitterBufferTarget?: number | null; playoutDelayHint?: number | null };
    try {
        if ("jitterBufferTarget" in r) {
            r.jitterBufferTarget = ms;
            return true;
        }
        if ("playoutDelayHint" in r) {
            r.playoutDelayHint = ms / 1000;
            return true;
        }
    } catch {
        /* el navegador no lo admite: queda su valor */
    }
    return false;
}
