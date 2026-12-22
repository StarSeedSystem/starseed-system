/**
 * internet-gratuito/bluetooth-publico — qué enlaces Bluetooth son de internet público y cuándo abrir uno (INT1222-B · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.5.
 *
 * En la red local basta con saludar; por Bluetooth hay que conectar antes, los sitios son pocos (6) y el motor privado
 * saluda por todo enlace sin reconocer con la identidad del aparato y los ids de la cuenta. A una neurona ajena no hay
 * que darle nada de eso: aquí se apunta qué enlaces son públicos para que el motor privado calle en ellos.
 *
 * Puro y pequeño: lo cargan el motor Bluetooth y el enlace público. Sin red ni DOM.
 */

import type { EnlaceBleNativo, EstadoBleNativo, VecinoBleNativo } from "@/lib/malla/bluetooth-directo";

/** Sitios de la app nativa (`MAX_ENLACES` de `ble_trama.rs`). */
const SITIOS = 6;
/** Estos quedan siempre para las neuronas de la cuenta. */
const SITIOS_PRIVADOS = 2;
const MAX_ABIERTOS = 2;
/** Quien conecta para internet público saluda al momento: en ese rato el motor privado espera antes de presentarse. */
export const ESPERA_PRIVADO_MS = 6_000;
/** Sin contestar en este tiempo, el otro no usa el internet gratuito (o su app es anterior): se le deja en paz. */
const SIN_RESPUESTA_MS = 45_000;
const DESCANSO_VECINO_MS = 30 * 60_000;
const ENTRE_INTENTOS_MS = 60_000;
const MAX_ENTRE_INTENTOS_MS = 15 * 60_000;
const OIDO_HACE_MS = 15_000;
const RSSI_MIN = -88;

type EnlaceVisto = Pick<EnlaceBleNativo, "id" | "rol" | "vecino" | "neurona" | "abierto_hace_ms">;

export interface RegistroBlePublico {
  /** Llegó un saludo público por ese enlace. */
  marcar(enlace: string): void;
  /** ¿Es un enlace de internet público? Los que abrió este aparato lo son desde que aparecen. */
  esPublico(e: EnlaceVisto): boolean;
  /** ¿Debe callar el motor privado en ese enlace ahora? */
  reservado(e: EnlaceVisto, gratuitoActivo: boolean, ahora: number): boolean;
  /** Este aparato va a conectar con ese vecino para internet público. */
  abriendo(vecino: string, ahora: number): void;
  abiertoPorMi(e: EnlaceVisto): boolean;
  /** Olvida lo cerrado y devuelve al motor privado lo que resultó ser de la cuenta. */
  podar(estado: EstadoBleNativo, ahora: number): void;
  intentos(): ReadonlyMap<string, number>;
}

export function crearRegistroBlePublico(): RegistroBlePublico {
  const publicos = new Set<string>();
  /** Vecino al que se conectó → cuándo. */
  const mios = new Map<string, number>();
  /** Desde cuándo está abierto cada uno (la foto de la app puede tener ya unos segundos). */
  const desde = new Map<string, number>();
  const edad = (e: EnlaceVisto, ahora: number): number => {
    if (!desde.has(e.id)) desde.set(e.id, ahora - e.abierto_hace_ms);
    return ahora - (desde.get(e.id) as number);
  };
  const abiertoPorMi = (e: EnlaceVisto): boolean => e.rol === "central" && e.vecino !== null && mios.has(e.vecino);
  const esPublico = (e: EnlaceVisto): boolean => e.neurona === null && (publicos.has(e.id) || abiertoPorMi(e));
  return {
    marcar: (enlace) => void publicos.add(enlace),
    esPublico,
    abiertoPorMi,
    reservado: (e, activo, ahora) => activo && e.neurona === null && (esPublico(e) || (e.rol === "periferico" && edad(e, ahora) < ESPERA_PRIVADO_MS)),
    abriendo: (vecino, ahora) => void mios.set(vecino, ahora),
    podar(estado, ahora) {
      const abiertos = new Set(estado.enlaces.map((e) => e.id));
      for (const id of [...publicos]) if (!abiertos.has(id)) publicos.delete(id);
      for (const id of [...desde.keys()]) if (!abiertos.has(id)) desde.delete(id);
      const conectados = new Set(estado.enlaces.map((e) => e.vecino));
      for (const [v, en] of [...mios]) if (!conectados.has(v) && ahora - en > DESCANSO_VECINO_MS) mios.delete(v);
      for (const v of estado.vecinos) {
        if (!v.propia && v.neurona === null) continue;
        mios.delete(v.id);
        if (v.enlace) publicos.delete(v.enlace);
      }
    },
    intentos: () => mios,
  };
}

/** El de esta página: lo comparten el motor Bluetooth privado y el enlace público. */
export const blePublico = crearRegistroBlePublico();

export interface PlanBle {
  /** Vecino con el que conectar ahora, o null. */
  abrir: string | null;
  /** Enlaces que este aparato abrió y ya no hacen falta. */
  cerrar: string[];
}

/** Qué abrir y qué cerrar en esta vuelta. Puro. */
export function planBlePublico(p: {
  estado: EstadoBleNativo;
  registro: RegistroBlePublico;
  activo: boolean;
  /** Este aparato no tiene internet ni conoce ninguna puerta. */
  necesita: boolean;
  /** Por ese enlace ya hay un vecino público con el que se habla. */
  contesta(enlace: string): boolean;
  /** Intentos seguidos sin encontrar a nadie. */
  fracasos: number;
  ultimoIntento: number;
  ahora: number;
}): PlanBle {
  const { estado: e, registro: r } = p;
  if (!e.activo || e.radio !== "encendida") return { abrir: null, cerrar: [] };
  const publicos = e.enlaces.filter((x) => r.esPublico(x));
  const cedibles = publicos.filter((x) => r.abiertoPorMi(x)).sort((a, b) => Number(p.contesta(a.id)) - Number(p.contesta(b.id)));
  const cerrar = cedibles.filter((x) => !p.activo || (!p.contesta(x.id) && x.abierto_hace_ms > SIN_RESPUESTA_MS)).map((x) => x.id);
  // Lo de la cuenta va primero: si casi no quedan sitios, se deja uno.
  if (!cerrar.length && cedibles.length && e.enlaces.length > SITIOS - SITIOS_PRIVADOS) cerrar.push(cedibles[0].id);
  if (cerrar.length || !p.activo || !p.necesita || !e.roles.includes("central")) return { abrir: null, cerrar };
  const espera = Math.min(MAX_ENTRE_INTENTOS_MS, ENTRE_INTENTOS_MS * 2 ** Math.min(10, p.fracasos));
  if (publicos.length >= MAX_ABIERTOS || e.enlaces.length >= SITIOS - SITIOS_PRIVADOS || p.ahora - p.ultimoIntento < espera) return { abrir: null, cerrar };
  const candidato = (v: VecinoBleNativo): boolean =>
    v.servidor && !v.propia && v.neurona === null && v.enlace === null && v.rssi >= RSSI_MIN && v.visto_hace_ms <= OIDO_HACE_MS && p.ahora - (r.intentos().get(v.id) ?? -Infinity) >= DESCANSO_VECINO_MS;
  const mejor = e.vecinos.filter(candidato).sort((a, b) => b.rssi - a.rssi)[0];
  return { abrir: mejor?.id ?? null, cerrar };
}
