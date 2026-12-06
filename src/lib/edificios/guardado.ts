/**
 * Guardado de edificios (EDI1205A).
 * Lógica pura: sin Supabase, sin `window`, sin `node:*`.
 * Serializar y leer con clave versionada y migración.
 */

import type { Edificio } from "./tipos";
import { validarEdificio, migrarEdificio } from "./modelo";

export const VERSION_ACTUAL = 1;

export type AlmacénEdificios = {
  guardar: (clave: string, datos: string) => Promise<boolean>;
  leer: (clave: string) => Promise<string | null>;
  borrar: (clave: string) => Promise<boolean>;
};

export interface EdificioGuardado {
  v: number;
  d: Edificio;
  guardado: string;
}

export function claveEdificio(id: string, version?: number): string {
  const v = version ?? VERSION_ACTUAL;
  return `edificio.${id}.v${v}`;
}

export function serializarEdificio(edificio: Edificio): string {
  const guardado = new Date().toISOString();
  const paquete: EdificioGuardado = {
    v: edificio.meta?.version ?? VERSION_ACTUAL,
    d: edificio,
    guardado,
  };
  return JSON.stringify(paquete);
}

export function leerEdificio(data: string | null | undefined): {
  edificio: Edificio | null;
  version: number | null;
  error?: string;
} {
  if (!data || typeof data !== "string") {
    return { edificio: null, version: null, error: "Datos vacíos o nulos" };
  }

  try {
    const paquete = JSON.parse(data) as EdificioGuardado;

    if (!paquete.d || typeof paquete.d !== "object") {
      return { edificio: null, version: null, error: "Estructura inválida: falta 'd'" };
    }

    const edificio = paquete.d;

    if (edificio.id && edificio.nombre && edificio.ambito) {
      if (!Array.isArray(edificio.pisos)) edificio.pisos = [];
      if (!Array.isArray(edificio.vínculos)) edificio.vínculos = [];

      if (!edificio.meta) {
        edificio.meta = { version: paquete.v };
      } else if (!edificio.meta.version) {
        edificio.meta.version = paquete.v;
      }

      if (edificio.meta.version < VERSION_ACTUAL) {
        const migrado = migrarEdificio(edificio, edificio.meta.version);
        return {
          edificio: migrado,
          version: paquete.v,
        };
      }

      return {
        edificio,
        version: paquete.v,
      };
    }

    return { edificio: null, version: null, error: "Estructura inválida: faltan campos requeridos" };
  } catch (e) {
    return {
      edificio: null,
      version: null,
      error: `Error de parseo JSON: ${e instanceof Error ? e.message : "Desconocido"}`,
    };
  }
}

export function guardarEdificio(
  almacen: AlmacénEdificios,
  edificio: Edificio
): Promise<boolean> {
  const clave = claveEdificio(edificio.id, edificio.meta?.version);
  const datos = serializarEdificio(edificio);
  return almacen.guardar(clave, datos);
}

export function leerEdificioDelAlmacen(
  almacen: AlmacénEdificios,
  id: string,
  version?: number
): Promise<Edificio | null> {
  return new Promise(async (resolve) => {
    const clave = claveEdificio(id, version);
    const data = await almacen.leer(clave);
    const { edificio } = leerEdificio(data);
    resolve(edificio);
  });
}

export function obtenerClavesPorEdificio(
  almacen: AlmacénEdificios,
  id: string
): Promise<string[]> {
  return Promise.resolve([]);
}

export function migrarEdificioDesdeVersion(
  edificio: Edificio,
  versionOrigen: number
): Edificio {
  // If the building already has a version >= target, no migration needed
  const versionActual = edificio.meta?.version ?? 0;
  if (versionActual >= VERSION_ACTUAL) {
    return edificio;
  }

  const resultado = { ...edificio };
  
  // Initialize arrays if missing
  if (!resultado.pisos) resultado.pisos = [];
  if (!resultado.vínculos) resultado.vínculos = [];

  // Ensure meta exists
  if (!resultado.meta) {
    resultado.meta = { version: VERSION_ACTUAL };
  } else {
    resultado.meta.version = VERSION_ACTUAL;
  }

  return resultado;
}

export function validarEdificioGuardado(edificio: Edificio): {
  validez: boolean;
  errores: string[];
  advertencias: string[];
} {
  const { valido, errores } = validarEdificio(edificio);
  const advertencias: string[] = [];

  if (!edificio.meta?.version || edificio.meta.version < VERSION_ACTUAL) {
    advertencias.push(
      `Versión del edificio (${edificio.meta?.version ?? "desconocida"}) desactualizada`
    );
  }

  if (!edificio.pisos || edificio.pisos.length === 0) {
    advertencias.push("El edificio no tiene pisos definidos");
  }

  return {
    validez: valido,
    errores,
    advertencias,
  };
}