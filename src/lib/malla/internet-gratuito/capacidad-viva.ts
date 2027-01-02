/**
 * internet-gratuito/capacidad-viva — cuánto da de verdad cada antena, aprendido con lo que ya pasa por ella (INT1222-X).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2. Sin DOM ni red propios.
 *
 * Nadie dice la capacidad de una antena: el sistema da la velocidad del enlace, no la de la casa. Aquí no se hace ninguna
 * prueba de velocidad. Mientras pasa internet de la malla se mira cuánto tarda en contestar internet: si el límite está
 * lleno y todo contesta como siempre, hay sitio y sube; si contesta más tarde o el aparato va justo, baja a la mitad.
 */

import { CAPACIDAD_SIN_MEDIR, type Antena, type LimiteAntena } from "./limites-antena";

/** Entre medidas, y solo mientras pasa algo. */
const CADA_MS = 3_000;
/** Igual que en el nodo Linux: 40 ms más que de costumbre, dos veces seguidas. */
const RETRASO_MS = 40;
const VECES = 2;
/** «De costumbre» es la respuesta más rápida de este rato: lo que tarda cuando no hay cola. */
const COSTUMBRE_MS = 10 * 60_000;
/** Lleno: usa al menos esta parte del límite. Con menos no se sabe si cabría más. */
const LLENO = 0.8;
const SUBE = 1.25;
/**
 * INT1222-AE · Con menos que esto una antena no llena la conexión de una casa: si internet contesta tarde, es por otra cosa
 * y frenarla no le devuelve nada a nadie. Es el mismo mínimo que el Wi-Fi nunca deja de dar. Lo que sí la baja es el aparato.
 */
const PESA_KBPS = 250;
/**
 * Tras llenar la conexión no se vuelve a acercar a ese punto durante este rato. Las bajadas que vienen detrás no lo
 * mueven: por debajo de ahí ya se sabía que cabía, así que quien llena es la casa.
 */
const PRUDENCIA = 0.8;
const PRUDENCIA_MS = 10 * 60_000;
/** Los relojes de la página llegan tarde: el aparato no da para más. */
const APARATO_JUSTO_MS = 500;
/** Rondas sin nada que contar antes de dejar de medir. */
const VACIAS = 3;
/** Nunca baja a cero: queda una parte pequeña de lo que se supone sin medir. */
const PARTE_MINIMA = 1 / 16;
const TECHO: Readonly<Record<Antena, number>> = { cable: 1_000_000, wifi: 300_000, halow: 8_000, bluetooth: 1_500, movil: 100_000, lora: 0, nfc: 0 };

export interface CapacidadViva {
  /** Capacidad aprendida, en kb/s. `null`: aún no se sabe nada distinto de lo que se supone. */
  kbps(antena: Antena): number | null;
  /** Han pasado estos bytes de la malla. Pone en marcha las medidas; sin tráfico no se mide nada. */
  contar(antena: Antena, sentido: string, bytes: number): void;
  /** Lo que tardó internet en una comprobación de las de siempre. */
  anotar(ms: number | null): void;
  /** Otra red: lo aprendido ya no vale. */
  olvidar(): void;
}

export function crearCapacidadViva(deps: {
  /** Límite vigente de esa antena: el de lo propio, que es también el de la malla salvo con la batería baja. */
  limite: (antena: Antena) => Pick<LimiteAntena, "propioKbps" | "motivo">;
  /** Cuánto tarda en contestar internet, en ms. `null`: este aparato no tiene internet propio. `Infinity`: no contestó. */
  retraso?: () => Promise<number | null>;
  /** Con la app escondida los relojes van tarde a propósito: no dicen nada del aparato. */
  aLaVista?: () => boolean;
  ahora: () => number;
  esperar: (ms: number) => Promise<void>;
}): CapacidadViva {
  const sabida = new Map<Antena, number>();
  const prudente = new Map<Antena, { kbps: number; hasta: number }>();
  const bajando = new Set<Antena>();
  let pasado = new Map<Antena, Map<string, number>>();
  let muestras: { t: number; ms: number }[] = [];
  let seguidas = 0;
  let justas = 0;
  let midiendo = false;

  const anotar = (ms: number | null): void => {
    if (ms === null || !Number.isFinite(ms) || ms < 0) return;
    const t = deps.ahora();
    // Solo hace falta guardar las que aún pueden llegar a ser la más rápida: las anteriores más lentas sobran.
    muestras = [...muestras.filter((m) => t - m.t < COSTUMBRE_MS && m.ms < ms), { t, ms }];
  };

  function ronda(ms: number, ido: number, retraso: number | null, justo: boolean): void {
    const cola = retraso !== null && muestras.length > 0 && retraso > muestras[0].ms + RETRASO_MS;
    anotar(retraso);
    seguidas = cola || justo ? seguidas + 1 : 0;
    justas = justo ? justas + 1 : 0;
    const bajaTodo = seguidas >= VECES;
    const bajaAparato = justas >= VECES;
    if (bajaTodo) seguidas = 0;
    if (bajaAparato) justas = 0;
    for (const [antena, sentidos] of pasado) {
      const tiene = sabida.get(antena) ?? CAPACIDAD_SIN_MEDIR[antena];
      const l = deps.limite(antena);
      const lleva = (Math.max(...sentidos.values()) * 8) / ms;
      const pesa = lleva >= PESA_KBPS;
      const baja = pesa ? bajaTodo : bajaAparato;
      const lleno = lleva >= l.propioKbps * LLENO;
      const p = prudente.get(antena);
      const vale = p !== undefined && ido < p.hasta;
      if (baja) {
        if (lleno && !vale && !bajando.has(antena)) prudente.set(antena, { kbps: tiene * PRUDENCIA, hasta: ido + PRUDENCIA_MS });
        bajando.add(antena);
        sabida.set(antena, Math.max(CAPACIDAD_SIN_MEDIR[antena] * PARTE_MINIMA, tiene / 2));
      } else if (lleno && !(pesa ? seguidas : justas) && l.motivo !== "manual") {
        const techo = Math.min(TECHO[antena], vale ? p.kbps : Infinity);
        bajando.delete(antena);
        if (tiene < techo) sabida.set(antena, Math.min(techo, tiene * SUBE));
      }
    }
  }

  async function medir(): Promise<void> {
    if (midiendo) return;
    midiendo = true;
    try {
      for (let vacias = 0; vacias < VACIAS; ) {
        const t0 = deps.ahora();
        pasado = new Map();
        await deps.esperar(CADA_MS);
        const justo = deps.aLaVista?.() !== false && deps.ahora() - t0 - CADA_MS > APARATO_JUSTO_MS;
        const retraso = (await deps.retraso?.().catch(() => null)) ?? null;
        vacias = pasado.size ? 0 : vacias + 1;
        const t = deps.ahora();
        if (t > t0) ronda(t - t0, t, retraso, justo);
      }
    } finally {
      midiendo = false;
    }
  }

  return {
    kbps: (antena) => sabida.get(antena) ?? null,
    contar(antena, sentido, bytes) {
      let s = pasado.get(antena);
      if (!s) pasado.set(antena, (s = new Map()));
      s.set(sentido, (s.get(sentido) ?? 0) + bytes);
      void medir();
    },
    anotar,
    olvidar() {
      sabida.clear();
      prudente.clear();
      bajando.clear();
      muestras = [];
      seguidas = justas = 0;
    },
  };
}
