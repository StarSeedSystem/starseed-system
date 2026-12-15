/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SOBRE DE SINCRONÍA DE NEURONA — mensaje que viaja entre aparatos.
 * ---------------------------------------------------------------------------
 * Define la estructura del sobre que transporta el estado de una neurona
 * entre sus aparatos, y las funciones para crearlo, validarlo y aplicarlo.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  type EstadoNeuronaSync,
  type RegistroCampoSync,
  CAMPOS_PROPIOS_APARATO,
  fusionarCamposNeurona,
  crearEstadoNeuronaSync,
} from "./sincronia-neurona";

/** Versión del protocolo del sobre. */
export const VERSION_SOBRE = 1 as const;

/** Clave de tipo del sobre. */
export const TIPO_SOBRE = "neurona-sync" as const;

/**
 * Sobre de sincronización que viaja entre aparatos de una neurona.
 * v: versión del protocolo (1)
 * k: clave de tipo ("neurona-sync")
 * neurona: id de la neurona a la que pertenece el sobre
 * de: id del aparato que emite el sobre
 * t: timestamp de emisión (ms desde epoch)
 * campos: mapa de campos a sincronizar (máx. 200, excluye CAMPOS_PROPIOS_APARATO)
 */
export interface SobreSync {
  v: 1;
  k: "neurona-sync";
  neurona: string;
  de: string;
  t: number;
  campos: Record<string, RegistroCampoSync>;
}

/**
 * Crea un sobre de sincronización a partir del estado local de la neurona.
 *
 * @param e - Estado de sincronía de la neurona en este aparato
 * @param solo - Lista opcional de nombres de campos a incluir (filtro)
 * @param ahora - Timestamp de emisión (por defecto Date.now())
 * @returns SobreSync listo para transmitir
 */
function esValorSerializadoJSON(valor: unknown): boolean {
  if (typeof valor === "function") return false;
  if (typeof valor === "symbol") return false;
  if (valor === undefined) return false;
  try {
    JSON.stringify(valor);
    return true;
  } catch {
    return false;
  }
}

export function crearSobre(
  e: EstadoNeuronaSync,
  solo?: readonly string[],
  ahora = Date.now()
): SobreSync {
  const camposFiltrados: Record<string, RegistroCampoSync> = {};
  let contador = 0;

  const camposFuente = solo ? solo : Object.keys(e.campos);

  for (const nombre of camposFuente) {
    if (contador >= 200) break;
    if (CAMPOS_PROPIOS_APARATO.has(nombre)) continue;

    const registro = e.campos[nombre];
    if (!registro) continue;

    if (!esValorSerializadoJSON(registro.valor)) continue;

    camposFiltrados[nombre] = registro;
    contador++;
  }

  return {
    v: VERSION_SOBRE,
    k: TIPO_SOBRE,
    neurona: e.neuronaId,
    de: e.aparatoId,
    t: ahora,
    campos: camposFiltrados,
  };
}

/**
 * Valida y parsea un sobre de sincronización desde un valor desconocido.
 * Rechaza estructuras malformadas, claves peligrosas y valores inválidos.
 *
 * @param x - Valor a validar como sobre
 * @returns SobreSync válido o null si no pasa la validación
 */
const CLAVES_PELIGROSAS = new Set(["__proto__", "constructor", "prototype"]);

function esClaveValidaCampo(clave: string): boolean {
  if (CLAVES_PELIGROSAS.has(clave)) return false;
  if (clave.length > 120) return false;
  if (/^\d+$/.test(clave)) return false;
  return true;
}

function tieneClavesPeligrosasEnPrototipo(obj: object): boolean {
  const proto = Object.getPrototypeOf(obj);
  return proto !== Object.prototype && proto !== null;
}

export function leerSobre(x: unknown): SobreSync | null {
  if (!x || typeof x !== "object") return null;

  const obj = x as Record<string, unknown>;

  if (obj.v !== VERSION_SOBRE) return null;
  if (obj.k !== TIPO_SOBRE) return null;
  if (typeof obj.neurona !== "string" || obj.neurona.length > 120) return null;
  if (typeof obj.de !== "string" || obj.de.length > 120) return null;
  if (typeof obj.t !== "number" || !Number.isFinite(obj.t)) return null;

  const campos = obj.campos;
  if (!campos || typeof campos !== "object") return null;

  if (tieneClavesPeligrosasEnPrototipo(campos)) return null;

  const claves = Reflect.ownKeys(campos);
  if (claves.length > 200) return null;

  const camposValidados: Record<string, RegistroCampoSync> = {};

  for (const clave of claves) {
    if (typeof clave !== "string") return null;
    if (!esClaveValidaCampo(clave)) return null;

    const valor = (campos as Record<string, unknown>)[clave];
    if (!valor || typeof valor !== "object") return null;
    const reg = valor as Record<string, unknown>;

    if (typeof reg.valor === "undefined") return null;
    if (typeof reg.timestamp !== "number" || !Number.isFinite(reg.timestamp)) return null;
    if (typeof reg.aparatoId !== "string" || reg.aparatoId.length > 120) return null;

    if (!esValorSerializadoJSON(reg.valor)) return null;

    camposValidados[clave] = {
      valor: reg.valor,
      timestamp: reg.timestamp,
      aparatoId: reg.aparatoId,
    };
  }

  return {
    v: VERSION_SOBRE,
    k: TIPO_SOBRE,
    neurona: obj.neurona as string,
    de: obj.de as string,
    t: obj.t as number,
    campos: camposValidados,
  };
}

/**
 * Aplica un sobre de sincronización al estado local de la neurona.
 * Rechaza sobres de otra neurona o del mismo aparato (eco).
 * Delegación en fusionarCamposNeurona para la fusión por timestamp.
 *
 * @param e - Estado local de la neurona
 * @param s - Sobre válido a aplicar
 * @returns Nuevo estado, lista de campos aplicados y lista de conflictos nuevos
 */
export function aplicarSobre(
  e: EstadoNeuronaSync,
  s: SobreSync
): { estado: EstadoNeuronaSync; aplicados: string[]; conflictos: string[] } {
  if (s.neurona !== e.neuronaId) {
    return { estado: e, aplicados: [], conflictos: [] };
  }
  if (s.de === e.aparatoId) {
    return { estado: e, aplicados: [], conflictos: [] };
  }

  const camposAntes = new Set(Object.keys(e.campos));
  const conflictosAntes = new Set(e.conflictos.map((c) => c.campo));

  const fusionado = fusionarCamposNeurona(e, s.campos, s.de);

  const camposDespues = new Set(Object.keys(fusionado.campos));
  const conflictosDespues = new Set(fusionado.conflictos.map((c) => c.campo));

  const aplicados: string[] = [];
  for (const campo of camposDespues) {
    if (!camposAntes.has(campo)) {
      aplicados.push(campo);
    } else {
      const antes = e.campos[campo];
      const despues = fusionado.campos[campo];
      if (antes && despues && (antes.timestamp !== despues.timestamp || antes.aparatoId !== despues.aparatoId)) {
        aplicados.push(campo);
      }
    }
  }

  const conflictos: string[] = [];
  for (const campo of conflictosDespues) {
    if (!conflictosAntes.has(campo)) {
      conflictos.push(campo);
    }
  }

  return { estado: fusionado, aplicados, conflictos };
}

/**
 * Devuelve los nombres de los campos cuyo timestamp es posterior al dado.
 *
 * @param e - Estado de sincronía de la neurona
 * @param desde - Timestamp de referencia (ms desde epoch)
 * @returns Array con los nombres de campos modificados después de `desde`
 */
export function camposCambiadosDesde(e: EstadoNeuronaSync, desde: number): string[] {
  const resultado: string[] = [];
  for (const [nombre, registro] of Object.entries(e.campos)) {
    if (registro.timestamp > desde) {
      resultado.push(nombre);
    }
  }
  return resultado;
}

export { fusionarCamposNeurona } from "./sincronia-neurona";
export type { EstadoNeuronaSync, RegistroCampoSync } from "./sincronia-neurona";