/**
 * internet-gratuito/ritmo — aplica el límite por segundo de cada antena a los bytes de verdad (INT1222).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.
 *
 * Reserva de turno: cada envío apunta cuándo queda libre la antena y espera hasta su hora. El orden de llegada se
 * conserva y no hay cola en memoria: quien espera es quien trae los bytes, así que frena al que los manda.
 */

import type { Antena } from "./limites-antena";

/** «ofrecido»: lo que esta neurona presta a la malla. «propio»: lo que usa de la malla. */
export type LadoRitmo = "ofrecido" | "propio";

/** Ráfaga sin espera: hace que una página ligera salga al momento sin subir la media. */
const RAFAGA_MS = 250;
/** Con el límite en 0 no se cierra de golpe: se vuelve a mirar (la batería o el permiso pueden cambiar). */
const REVISAR_MS = 500;
/** Espera máxima de un envío. Por debajo del plazo de acuse del túnel (20 s), para no darlo por muerto. */
const ESPERA_MAX_MS = 10_000;

export interface Ritmo {
  /** Espera el turno. `false`: esta antena no tiene límite disponible y no se debe enviar. */
  tomar(antena: Antena, lado: LadoRitmo, bytes: number): Promise<boolean>;
}

export function crearRitmo(deps: {
  /** kb/s vigentes, leídos en cada envío: cambiar un ajuste se nota al momento. */
  limiteKbps: (antena: Antena, lado: LadoRitmo) => number;
  ahora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}): Ritmo {
  const ahora = deps.ahora ?? (() => Date.now());
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const libreEn = new Map<string, number>();
  return {
    async tomar(antena, lado, bytes) {
      let esperado = 0;
      while (!(deps.limiteKbps(antena, lado) > 0)) {
        if (esperado >= ESPERA_MAX_MS) return false;
        await esperar(REVISAR_MS);
        esperado += REVISAR_MS;
      }
      const k = `${antena}|${lado}`;
      const t = ahora();
      const inicio = Math.max(libreEn.get(k) ?? 0, t - RAFAGA_MS);
      const fin = inicio + (bytes * 8) / deps.limiteKbps(antena, lado); // bits ÷ (kb/s) = ms
      libreEn.set(k, fin);
      if (fin > t) await esperar(Math.min(fin - t, ESPERA_MAX_MS));
      return true;
    },
  };
}
