/**
 * CTL1223A · el carril rápido de la entrada: qué orden puede viajar por un canal sin orden ni reenvíos.
 *
 * Por el canal de siempre (ordenado y fiable) un paquete perdido retiene todo lo que viene detrás hasta que se repite.
 * Para los trozos intermedios de un arrastre eso sobra: el siguiente trozo ya trae la posición buena. Todo lo demás
 * (apoyar, levantar, clic, tecla, texto, volumen, brillo) sigue por el canal fiable.
 *
 * Nada de esto relaja la puerta: cada orden va firmada, con su `seq` y su nonce. Lo nativo rechaza un `seq` menor que
 * el último cumplido, y de ahí salen las dos reglas:
 *  · un movimiento va por el rápido solo si ninguna orden fiable espera su acuse (si la adelantara, se perdería un clic);
 *  · un movimiento rechazado por viejo NO se repite (haría retroceder el puntero): si es el último, se asienta por el fiable.
 */

import type { EntradaControl } from "./pantalla-destino";

type Gesto = Extract<EntradaControl, { tipo: "gesto" }>;

export const CANAL_MOVIMIENTO = "movimiento";
/** Sin orden y sin reenvíos: lo perdido ya no interesa. */
export const INIT_MOVIMIENTO = { ordered: false, maxRetransmits: 0 } as const;
/** Quieto este tiempo sin acuse del último movimiento, su posición se repite por el canal fiable. */
export const ASIENTO_MIN_MS = 90;
export const ASIENTO_MAX_MS = 600;

/**
 * Rechazos que, en un movimiento, solo dicen que llegó tarde o de más. La página contesta «repetida»; lo nativo contesta
 * «firma» también a un `seq` viejo (el detalle queda en su registro). Una firma mala de verdad se verá igual: el asiento
 * y las órdenes fiables sí avisan.
 */
export const RECHAZOS_DE_VIEJO: ReadonlySet<string> = new Set(["repetida", "firma", "limite"]);

/** Un trozo intermedio: los mismos dedos que el gesto anterior, que seguían abajo y siguen abajo. */
export function esMovimiento(e: EntradaControl, previo: Gesto | null): e is Gesto {
    return (
        e.tipo === "gesto" &&
        e.sigue &&
        previo !== null &&
        previo.sigue &&
        e.dedos.length === previo.dedos.length &&
        e.dedos.every((d) => previo.dedos.some((p) => p.id === d.id))
    );
}

/** Dónde quedó cada dedo, sin recorrido: lo que se manda por el canal fiable para asentar el último movimiento. */
export function asentar(g: Gesto): Gesto {
    return {
        tipo: "gesto",
        sigue: true,
        dedos: g.dedos.map((d) => {
            const u = d.puntos[d.puntos.length - 1];
            return { id: d.id, puntos: [[u[0], u[1], 0]] };
        }),
    };
}

/** Espera antes de asentar: algo más que la ida y vuelta, para no repetir lo que solo tarda en acusarse. */
export function esperaAsiento(rttMs: number | null): number {
    if (rttMs === null || !Number.isFinite(rttMs) || rttMs < 0) return ASIENTO_MIN_MS;
    return Math.min(ASIENTO_MAX_MS, Math.max(ASIENTO_MIN_MS, Math.round(rttMs * 1.5)));
}
