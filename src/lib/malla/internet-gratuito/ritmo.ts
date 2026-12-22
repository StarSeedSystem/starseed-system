/**
 * internet-gratuito/ritmo — aplica el límite por segundo de cada antena a los bytes de verdad (INT1222).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.
 *
 * Turnos: cada antena atiende un envío a la vez y lo que falta espera. No hay cola de datos en memoria: quien espera es
 * quien trae los bytes, así que frena al que los manda. Cuando varias neuronas piden a la vez se les reparte por igual,
 * abran una conexión o cincuenta; quien aporta más a esta neurona recibe el doble. Lo que una no usa lo aprovecha otra.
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
/** Sin pedir nada durante este rato, una neurona ya no está compitiendo. */
const SIN_PEDIR_MS = 1000;

export interface Ritmo {
  /**
   * Espera el turno. `false`: esta antena no tiene límite disponible y no se debe enviar. `quien`: la neurona a la que
   * se le cuenta; `peso`: su parte frente a las demás.
   */
  tomar(antena: Antena, lado: LadoRitmo, bytes: number, quien?: string, peso?: number): Promise<boolean>;
}

interface Turno {
  quien: string;
  bytes: number;
  peso: number;
  desde: number;
  seguir(hay: boolean): void;
}

interface Cola {
  turnos: Turno[];
  /** Cuándo queda libre la antena. */
  libre: number;
  /** Lo ya dado a cada neurona que compite (bytes ÷ peso) y cuándo pidió por última vez: va primero quien menos lleva. */
  llevan: Map<string, { v: number; t: number }>;
  /** Lo que llevaba la última atendida: ahí entra quien empieza a pedir ahora. */
  alDia: number;
  andando: boolean;
}

export function crearRitmo(deps: {
  /** kb/s vigentes, leídos en cada envío: cambiar un ajuste se nota al momento. */
  limiteKbps: (antena: Antena, lado: LadoRitmo) => number;
  ahora?: () => number;
  esperar?: (ms: number) => Promise<void>;
}): Ritmo {
  const ahora = deps.ahora ?? (() => Date.now());
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const colas = new Map<string, Cola>();
  const lleva = (c: Cola, quien: string): number => c.llevan.get(quien)?.v ?? 0;

  async function atender(c: Cola, limite: () => number): Promise<void> {
    if (c.andando) return;
    c.andando = true;
    while (c.turnos.length) {
      const kbps = limite();
      if (!(kbps > 0)) {
        await esperar(REVISAR_MS);
        for (const x of c.turnos.filter((y) => ahora() - y.desde >= ESPERA_MAX_MS)) {
          c.turnos.splice(c.turnos.indexOf(x), 1);
          x.seguir(false);
        }
        continue;
      }
      const x = c.turnos.reduce((a, b) => (lleva(c, b.quien) < lleva(c, a.quien) ? b : a));
      c.turnos.splice(c.turnos.indexOf(x), 1);
      const t = ahora();
      c.alDia = lleva(c, x.quien);
      c.llevan.set(x.quien, { v: c.alDia + x.bytes / x.peso, t });
      c.libre = Math.max(c.libre, t - RAFAGA_MS) + (x.bytes * 8) / kbps; // bits ÷ (kb/s) = ms
      const plazo = x.desde + ESPERA_MAX_MS;
      await esperar(Math.max(0, Math.min(c.libre, plazo) - t));
      if (c.libre > plazo) c.libre = ahora(); // pasó por plazo: no lo pagan los que vienen detrás
      x.seguir(true);
    }
    c.andando = false;
  }

  return {
    tomar(antena, lado, bytes, quien = "", peso = 1) {
      const k = `${antena}|${lado}`;
      let c = colas.get(k);
      if (!c) colas.set(k, (c = { turnos: [], libre: 0, llevan: new Map(), alDia: 0, andando: false }));
      const cola = c;
      // Quien llega ahora empieza a la par de los demás: no cobra lo que no pidió antes.
      const t = ahora();
      const suyo = cola.llevan.get(quien);
      if (suyo && t - suyo.t <= SIN_PEDIR_MS) suyo.t = t;
      else {
        for (const [q, x] of cola.llevan) if (t - x.t > SIN_PEDIR_MS && !cola.turnos.some((y) => y.quien === q)) cola.llevan.delete(q);
        cola.llevan.set(quien, { v: Math.max(suyo?.v ?? 0, cola.alDia), t });
      }
      return new Promise((seguir) => {
        cola.turnos.push({ quien, bytes, peso, desde: t, seguir });
        void atender(cola, () => deps.limiteKbps(antena, lado));
      });
    },
  };
}
