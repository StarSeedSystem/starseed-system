/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ALMACÉN DE SINCRONÍA DE NEURONA — Persistencia de la cola sin enlace.
 * ---------------------------------------------------------------------------
 * Permite guardar y cargar el estado de sincronización (cola pendiente,
 * conflictos y campos) en un almacén inyectable (localStorage u otro),
 * aplicando límites máximos, recorte de elementos más antiguos y saneamiento
 * robusto de datos corruptos o de otros aparatos/neuronas.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { EstadoNeuronaSync, crearEstadoNeuronaSync } from "./sincronia-neurona";

export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
  borrar?(k: string): void;
}

export const MAX_COLA = 500;
export const MAX_CONFLICTOS = 100;
export const MAX_BYTES = 512 * 1024;

export const claveSync = (neuronaId: string, aparatoId: string): string =>
  `starseed.neurona-sync.v1.${neuronaId}.${aparatoId}`;

/**
 * Sanea y recorta un EstadoNeuronaSync respetando los límites máximos.
 * Conserva los elementos más recientes (el final de los arrays o según timestamp).
 */
function sanearYRecortarEstado(estado: unknown, neuronaIdEsperada: string, aparatoIdEsperado: string): EstadoNeuronaSync {
  if (!estado || typeof estado !== "object") {
    return crearEstadoNeuronaSync(neuronaIdEsperada, aparatoIdEsperado);
  }

  const bruto = estado as Partial<EstadoNeuronaSync>;
  const neuronaId = typeof bruto.neuronaId === "string" ? bruto.neuronaId : neuronaIdEsperada;
  const aparatoId = typeof bruto.aparatoId === "string" ? bruto.aparatoId : aparatoIdEsperado;

  // Si el guardado es de otra neurona o aparato, estado nuevo
  if (neuronaId !== neuronaIdEsperada || aparatoId !== aparatoIdEsperado) {
    return crearEstadoNeuronaSync(neuronaIdEsperada, aparatoIdEsperado);
  }

  const camposValidos: EstadoNeuronaSync["campos"] = {};
  if (bruto.campos && typeof bruto.campos === "object" && bruto.campos !== null) {
    for (const [k, v] of Object.entries(bruto.campos)) {
      if (v && typeof v === "object") {
        const rc = v as any;
        const timestamp = typeof rc.timestamp === "number" && Number.isFinite(rc.timestamp) ? rc.timestamp : Date.now();
        const apId = typeof rc.aparatoId === "string" ? rc.aparatoId : aparatoId;
        camposValidos[k] = {
          valor: rc.valor,
          timestamp,
          aparatoId: apId,
        };
      }
    }
  }

  let colaPendiente: EstadoNeuronaSync["colaPendiente"] = [];
  if (Array.isArray(bruto.colaPendiente)) {
    for (const item of bruto.colaPendiente) {
      if (item && typeof item === "object") {
        const it = item as any;
        const timestamp = typeof it.timestamp === "number" && Number.isFinite(it.timestamp) ? it.timestamp : Date.now();
        const intentos = typeof it.intentos === "number" && Number.isFinite(it.intentos) ? it.intentos : 0;
        const campo = typeof it.campo === "string" ? it.campo : "desconocido";
        const id = typeof it.id === "string" ? it.id : `${campo}-${timestamp}`;
        colaPendiente.push({
          id,
          campo,
          valor: it.valor,
          timestamp,
          intentos,
        });
      }
    }
  }

  // Recortar cola: conserva las últimas MAX_COLA (más recientes al final)
  if (colaPendiente.length > MAX_COLA) {
    colaPendiente = colaPendiente.slice(colaPendiente.length - MAX_COLA);
  }

  let conflictos: EstadoNeuronaSync["conflictos"] = [];
  if (Array.isArray(bruto.conflictos)) {
    for (const conf of bruto.conflictos) {
      if (conf && typeof conf === "object") {
        const cf = conf as any;
        const timestampLocal = typeof cf.timestampLocal === "number" && Number.isFinite(cf.timestampLocal) ? cf.timestampLocal : Date.now();
        const timestampRemoto = typeof cf.timestampRemoto === "number" && Number.isFinite(cf.timestampRemoto) ? cf.timestampRemoto : Date.now();
        const resueltoEn = typeof cf.resueltoEn === "number" && Number.isFinite(cf.resueltoEn) ? cf.resueltoEn : Date.now();
        const campo = typeof cf.campo === "string" ? cf.campo : "desconocido";
        conflictos.push({
          campo,
          valorLocal: cf.valorLocal,
          valorRemoto: cf.valorRemoto,
          timestampLocal,
          timestampRemoto,
          resueltoEn,
        });
      }
    }
  }

  // Recortar conflictos: conserva los últimos MAX_CONFLICTOS
  if (conflictos.length > MAX_CONFLICTOS) {
    conflictos = conflictos.slice(conflictos.length - MAX_CONFLICTOS);
  }

  return {
    neuronaId,
    aparatoId,
    campos: camposValidos,
    colaPendiente,
    conflictos,
  };
}

/**
 * Guarda el estado de sincronización serializándolo en el almacén.
 * Si el JSON supera MAX_BYTES, recorta cola y conflictos y reintenta.
 * Devuelve false si aun así no cabe o si el almacén lanza una excepción.
 */
export function guardarEstadoSync(a: AlmacenTexto, e: EstadoNeuronaSync): boolean {
  try {
    const k = claveSync(e.neuronaId, e.aparatoId);
    let estadoParaGuardar: EstadoNeuronaSync = {
      ...e,
      colaPendiente: [...e.colaPendiente],
      conflictos: [...e.conflictos],
    };

    let json = JSON.stringify(estadoParaGuardar);

    // Si supera MAX_BYTES, recortar cola y conflictos progresivamente
    if (json.length > MAX_BYTES) {
      if (estadoParaGuardar.colaPendiente.length > MAX_COLA) {
        estadoParaGuardar.colaPendiente = estadoParaGuardar.colaPendiente.slice(
          estadoParaGuardar.colaPendiente.length - MAX_COLA
        );
      } else {
        estadoParaGuardar.colaPendiente = estadoParaGuardar.colaPendiente.slice(
          Math.floor(estadoParaGuardar.colaPendiente.length / 2)
        );
      }

      if (estadoParaGuardar.conflictos.length > MAX_CONFLICTOS) {
        estadoParaGuardar.conflictos = estadoParaGuardar.conflictos.slice(
          estadoParaGuardar.conflictos.length - MAX_CONFLICTOS
        );
      } else {
        estadoParaGuardar.conflictos = estadoParaGuardar.conflictos.slice(
          Math.floor(estadoParaGuardar.conflictos.length / 2)
        );
      }

      json = JSON.stringify(estadoParaGuardar);
    }

    if (json.length > MAX_BYTES) {
      return false;
    }

    a.escribir(k, json);
    return true;
  } catch {
    return false;
  }
}

/**
 * Carga el estado de sincronización desde el almacén.
 * Si falta, es corrupto o pertenece a otra neurona/aparato, devuelve un estado nuevo.
 * Sanea y recorta cola y conflictos a los máximos permitidos.
 */
export function cargarEstadoSync(a: AlmacenTexto, neuronaId: string, aparatoId: string): EstadoNeuronaSync {
  try {
    const k = claveSync(neuronaId, aparatoId);
    const raw = a.leer(k);
    if (!raw) {
      return crearEstadoNeuronaSync(neuronaId, aparatoId);
    }
    const parsed = JSON.parse(raw);
    return sanearYRecortarEstado(parsed, neuronaId, aparatoId);
  } catch {
    return crearEstadoNeuronaSync(neuronaId, aparatoId);
  }
}

/**
 * Borra el estado de sincronización del almacén.
 */
export function olvidarEstadoSync(a: AlmacenTexto, neuronaId: string, aparatoId: string): void {
  try {
    const k = claveSync(neuronaId, aparatoId);
    if (typeof a.borrar === "function") {
      a.borrar(k);
    } else {
      a.escribir(k, "");
    }
  } catch {
    // Silencioso ante fallos del almacén
  }
}
