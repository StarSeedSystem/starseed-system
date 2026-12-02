/**
 * canal-multitrayecto — un archivo por VARIOS enlaces abiertos a la vez (2026-10-10).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Envuelve varios `CanalArchivos` (enlace local emparejado sin internet, canal de la malla de la
 * cuenta, vínculo entre cuentas) en UNO que el motor de archivos (`archivos-malla.ts`) usa sin
 * saberlo: los mensajes de control (oferta, fin, cancelar…) van por el enlace principal y los
 * TROZOS se reparten entre todos según la capacidad medida de cada uno (selector ponderado de
 * `eleccion-enlace.ts`), saltando en esa vuelta el que tenga su cola llena o falle.
 *
 * El receptor no necesita nada especial: guarda cada trozo por su índice venga por donde venga y
 * verifica el archivo entero con su SHA-256 al final (`archivos-malla` espera a tener todos los
 * trozos antes de verificar, porque por varios caminos el «fin» puede adelantarse a un trozo).
 *
 * Sin DOM ni red propios: se prueba con canales de mentira. Nunca lanza.
 *
 * (ARC1108B) Cada trozo sale por UN solo enlace (reparto, nunca duplicado: `reparto()` suma
 * exactamente los trozos enviados). El trozo de la transferencia es el MENOR que sugieren los enlaces
 * (`tamanoTrozo`: 46 KiB si va el TCP de la app nativa, 63 KiB si solo hay enlaces directos). Y basta
 * con que UNO lleve binario para ofrecer binario: a los que solo llevan texto, el trozo binario se les
 * manda como `archivo.chunk` en base64 (el receptor admite los dos caminos para el mismo archivo).
 *
 * (BLE1108A) El Bluetooth directo (`ble:<id>`) nunca entra aquí: `enlacesParaReparto` lo deja fuera
 * del reparto (o lo usa SOLO si es el único P2P), para que sus trozos de 10 KiB y su ritmo de
 * 10–60 KB/s no frenen a los demás enlaces.
 */

import { TAM_TROZO_POR_DEFECTO, trozoBinarioATexto, type CanalArchivos } from "@/lib/network/archivos-malla";
import {
  crearSelectorPonderado,
  elegirCaminosControl,
  pesosPorCapacidad,
  type CarrilMedido,
  type EleccionCaminos,
  type FuncionControl,
  type OpcionesCaminos,
} from "@/lib/malla/eleccion-enlace";
import type { Lana } from "@/lib/malla/matriz-enlaces";

export interface SubcanalArchivos {
  id: string;
  canal: CanalArchivos;
  /** Capacidad medida (kbps) para el peso del reparto; null = sin medir. */
  capacidadKbps?: number | null;
  /** (MAL1201A) Carril de la matriz que lleva este subcanal, si se conoce: el elector lo reevalúa. */
  lana?: Lana;
}

export interface CanalMultitrayecto extends CanalArchivos {
  /** Trozos enviados por cada enlace hasta ahora (lo que se enseña: «por dónde fue»). */
  reparto(): Record<string, number>;
  /** Ids de los enlaces que componen el canal, el principal primero. */
  enlaces(): string[];
  /**
   * (MAL1201A) Reevalúa en marcha sin cortar la sesión: cambia el peso de los enlaces que sigan
   * vivos (los ids que no estén se ignoran). El selector se reconstruye con los pesos nuevos.
   */
  repesar?(pesos: Array<{ id: string; peso: number }>): void;
  /** (MAL1201A) Retira del reparto un enlace caído; el canal sigue con los demás. */
  retirar?(id: string): void;
  /**
   * (MAL1201A) Aplica el elector único de caminos (`elegirCaminosControl`): con lo MEDIDO de cada
   * carril de la pareja decide qué carril(es) llevan el archivo y reevalúa el reparto en marcha,
   * retirando los caídos sin cortar la sesión. Devuelve la elección para el registro honesto.
   */
  reevaluar?(carriles: CarrilMedido[], funciones?: FuncionControl[], opciones?: OpcionesCaminos): EleccionCaminos;
}

/** Por encima de esto (bytes en cola) un enlace se salta en esa vuelta. 1 MiB, como el motor. */
export const UMBRAL_COLA_MULTI = 1_048_576;

const PREFIJO_TROZO = '{"t":"archivo.chunk"';

/** ¿Este texto es un trozo de archivo? (el motor lo serializa con `t` primero). */
export function esTrozo(texto: string): boolean {
  return typeof texto === "string" && texto.startsWith(PREFIJO_TROZO);
}

export function crearCanalMultitrayecto(subcanales: SubcanalArchivos[], opts: { umbralCola?: number } = {}): CanalMultitrayecto {
  let subs = subcanales.filter((s) => s && s.canal && typeof s.canal.enviar === "function");
  const umbral = opts.umbralCola ?? UMBRAL_COLA_MULTI;
  let selector = crearSelectorPonderado(pesosPorCapacidad(subs.map((s) => ({ id: s.id, capacidadKbps: s.capacidadKbps }))));
  const cuenta: Record<string, number> = {};
  for (const s of subs) cuenta[s.id] = 0;
  const porId = new Map(subs.map((s) => [s.id, s] as const));

  const cola = (s: SubcanalArchivos): number => {
    try {
      return s.canal.bufferedAmount?.() ?? 0;
    } catch {
      return 0;
    }
  };

  /** Envía un trozo por el siguiente enlace que pueda; prueba los demás si uno falla. */
  const enviarTrozo = (mandar: (s: SubcanalArchivos) => boolean): boolean => {
    const saltar = new Set<string>();
    for (const s of subs) if (cola(s) > umbral) saltar.add(s.id);
    if (saltar.size === subs.length) saltar.clear(); // todos llenos: el motor ya esperó; se intenta igual
    for (let i = 0; i < subs.length; i++) {
      const id = selector.siguiente(saltar);
      if (!id) break;
      const s = porId.get(id);
      let ok = false;
      try {
        ok = !!s && mandar(s);
      } catch {
        ok = false;
      }
      if (ok) {
        cuenta[id] = (cuenta[id] ?? 0) + 1;
        return true;
      }
      saltar.add(id);
    }
    return false;
  };

  /** Control: por el principal y, si falla, por el siguiente que funcione. */
  const enviarControl = (texto: string): boolean => {
    for (const s of subs) {
      try {
        if (s.canal.enviar(texto)) return true;
      } catch {
        /* siguiente */
      }
    }
    return false;
  };

  const algunoBinario = subs.some((s) => typeof s.canal.enviarBinario === "function");

  /** (ARC1108B) El trozo que llevan TODOS los enlaces: el menor que sugieren (16 KiB el que no dice nada). */
  const tamanoTrozo = (): number => {
    let menor = Infinity;
    for (const s of subs) {
      let t: unknown;
      try {
        t = s.canal.tamanoTrozo?.();
      } catch {
        t = undefined;
      }
      menor = Math.min(menor, typeof t === "number" && Number.isFinite(t) && t > 0 ? t : TAM_TROZO_POR_DEFECTO);
    }
    return Number.isFinite(menor) ? menor : TAM_TROZO_POR_DEFECTO;
  };

  const canal: CanalMultitrayecto = {
    enviar(texto: string): boolean {
      if (!subs.length) return false;
      if (esTrozo(texto)) return enviarTrozo((s) => s.canal.enviar(texto));
      return enviarControl(texto);
    },
    tamanoTrozo,
    // (ARC1108B) Basta con que UNO lleve binario: el modo se negocia una vez para toda la transferencia
    // y a los enlaces de solo texto el trozo les llega en base64 (se convierte una vez, si hace falta).
    ...(algunoBinario
      ? {
          enviarBinario(buf: ArrayBuffer): boolean {
            let comoTexto: string | null | undefined;
            return enviarTrozo((s) => {
              if (typeof s.canal.enviarBinario === "function") return !!s.canal.enviarBinario(buf);
              if (comoTexto === undefined) comoTexto = trozoBinarioATexto(buf);
              return !!comoTexto && s.canal.enviar(comoTexto);
            });
          },
        }
      : {}),
    // El motor espera mientras esto supere su umbral: espera solo si TODOS los enlaces van llenos.
    bufferedAmount(): number {
      if (!subs.length) return 0;
      return Math.min(...subs.map(cola));
    },
    alMensaje(cb) {
      const bajas = subs.map((s) => {
        try {
          return s.canal.alMensaje(cb);
        } catch {
          return () => undefined;
        }
      });
      return () => {
        for (const b of bajas) {
          try {
            b();
          } catch {
            /* noop */
          }
        }
      };
    },
    reparto: () => ({ ...cuenta }),
    enlaces: () => subs.map((s) => s.id),
    // (MAL1201A) Reevalúa en marcha: reconstruye el selector con pesos nuevos sin tocar los trozos
    // ya enviados ni la cola (la sesión no se corta).
    repesar(pesos) {
      const vivos = new Set(subs.map((s) => s.id));
      selector = crearSelectorPonderado(pesos.filter((p) => vivos.has(p.id) && Number.isFinite(p.peso) && p.peso > 0));
    },
    // (MAL1201A) Un carril que cae se retira del reparto; los demás siguen llevando trozos.
    retirar(id) {
      if (!porId.has(id)) return;
      subs = subs.filter((s) => s.id !== id);
      porId.delete(id);
      selector = crearSelectorPonderado(pesosPorCapacidad(subs.map((s) => ({ id: s.id, capacidadKbps: s.capacidadKbps }))));
    },
    // (MAL1201A) El elector único decide y el canal lo aplica: reparte el peso entre los carriles
    // elegidos para el archivo (su caudal medido) y retira los caídos, sin cortar la sesión.
    reevaluar(carriles, funciones = ["archivo"], opciones = {}) {
      const eleccion = elegirCaminosControl(carriles, funciones, opciones);
      const asign = eleccion.asignaciones.find((a) => a.funcion === "archivo") ?? eleccion.asignaciones[0];
      const lanas = new Set<Lana>(asign?.lanas ?? []);
      const pesos: Array<{ id: string; peso: number }> = [];
      for (const s of subs) {
        if (!s.lana || !lanas.has(s.lana)) continue;
        const c = carriles.find((x) => x.lana === s.lana)?.caudalKbps;
        pesos.push({ id: s.id, peso: typeof c === "number" && Number.isFinite(c) && c > 0 ? c : 1 });
      }
      if (pesos.length) canal.repesar?.(pesos);
      for (const c of carriles) {
        if (c.disponible !== false) continue;
        const caido = subs.find((s) => s.lana === c.lana);
        if (caido) canal.retirar?.(caido.id);
      }
      return eleccion;
    },
  };
  return canal;
}
